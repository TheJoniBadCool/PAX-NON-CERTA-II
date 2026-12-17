function createRandomMapSeed() {
    return String(Math.floor(Math.random() * 4294967296));
}

function generateRiverPaths(board, biomes, random = Math.random, map = getTerritoryMap(board.length)) {
    const size = board.length;
    const count = (size === 12 ? 1 : 2) + Math.floor(random() * 3);
    const shuffle = values => {
        const result = [...values];
        for (let i = result.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [result[i], result[j]] = [result[j], result[i]];
        }
        return result;
    };
    const isOpen = id => map.provinceCells[id] >= 0 && !board[Math.floor(id / size)][id % size] &&
        biomes[Math.floor(id / size)][id % size] !== 'mountain';
    const edgeIds = new Set(map.borders.flatMap(border =>
        border.cells[1] === -1 ? [border.cells[0]] :
            map.provinceCells[border.cells[0]] >= 0 && map.provinceCells[border.cells[1]] === -1 ? [border.cells[0]] :
                map.provinceCells[border.cells[1]] >= 0 && map.provinceCells[border.cells[0]] === -1 ? [border.cells[1]] : []));
    const sources = shuffle(map.cells.filter(cell => isOpen(cell.id) &&
        !edgeIds.has(cell.id) && cell.neighbors.some(id =>
            biomes[Math.floor(id / size)][id % size] === 'mountain')));
    const paths = [];
    for (const source of sources) {
        const queue = [source.id];
        const previous = new Map([[source.id, null]]);
        let destination = null;
        for (let i = 0; i < queue.length; i++) {
            const id = queue[i];
            if (edgeIds.has(id)) {
                destination = id;
                break;
            }
            for (const next of shuffle(map.cells[id].neighbors)) {
                if (isOpen(next) && !previous.has(next)) {
                    previous.set(next, id);
                    queue.push(next);
                }
            }
        }
        if (destination === null) continue;
        const path = [];
        for (let id = destination; id !== null; id = previous.get(id)) {
            path.push([Math.floor(id / size), id % size]);
        }
        paths.push(path.reverse());
        if (paths.length === count) break;
    }
    return paths;
}

function generateBiomes(board, random = Math.random, map = getTerritoryMap(board.length)) {
    const size = board.length;
    const biomes = Array.from({ length: size }, () => Array(size).fill('plains'));
    const squares = [];
    const protectedGates = new Set();
    board.forEach((row, r) => row.forEach((piece, c) => {
        if (map.provinceCells[r * size + c] < 0) {
            biomes[r][c] = 'sea';
            return;
        }
        squares.push([r, c]);
        if (isTowerPiece(piece)) {
            const [dr, dc] = getTowerGate(piece);
            protectedGates.add(`${r + dr},${c + dc}`);
        }
    }));
    const adjacent = (r, c) => getTerritoryNeighbors(r, c, map);
    const connected = () => {
        const open = squares.filter(([r, c]) =>
            biomes[r][c] !== 'mountain' && !isTowerPiece(board[r][c]));
        if (!open.length) return true;
        const seen = new Set([open[0].join(',')]);
        const queue = [open[0]];
        for (let i = 0; i < queue.length; i++) {
            adjacent(...queue[i]).forEach(([r, c]) => {
                const key = `${r},${c}`;
                if (biomes[r][c] !== 'mountain' && biomes[r][c] !== 'sea' &&
                    !isTowerPiece(board[r][c]) && !seen.has(key)) {
                    seen.add(key);
                    queue.push([r, c]);
                }
            });
        }
        return seen.size === open.length;
    };
    const total = squares.length;
    const targets = {
        mountain: Math.round(total * 0.1),
        hill: Math.round(total * 0.2),
        forest: Math.round(total * 0.2)
    };
    const patchLimits = { mountain: 6, hill: 10, forest: 10 };
    for (const biome of ['mountain', 'hill', 'forest']) {
        for (let count = 0; count < targets[biome]; count++) {
            const patches = Array.from({ length: size }, () => Array(size).fill(-1));
            const patchSizes = [];
            squares.forEach(([r, c]) => {
                if (biomes[r][c] !== biome || patches[r][c] !== -1) return;
                const id = patchSizes.length;
                const queue = [[r, c]];
                patches[r][c] = id;
                for (let i = 0; i < queue.length; i++) {
                    adjacent(...queue[i]).forEach(([rr, cc]) => {
                        if (biomes[rr][cc] === biome && patches[rr][cc] === -1) {
                            patches[rr][cc] = id;
                            queue.push([rr, cc]);
                        }
                    });
                }
                patchSizes.push(queue.length);
            });
            const candidates = squares.filter(([r, c]) => biomes[r][c] === 'plains' &&
                !isTowerPiece(board[r][c]) &&
                !protectedGates.has(`${r},${c}`) &&
                (biome !== 'mountain' || !board[r][c]));
            const ranked = candidates.map(([r, c]) => {
                const neighbors = adjacent(r, c);
                const similar = neighbors.filter(([rr, cc]) => biomes[rr][cc] === biome).length;
                const mountains = neighbors.filter(([rr, cc]) => biomes[rr][cc] === 'mountain').length;
                const neighboringPatches = new Set(neighbors.map(([rr, cc]) => patches[rr][cc])
                    .filter(id => id !== -1));
                const resultingSize = 1 + [...neighboringPatches]
                    .reduce((sum, id) => sum + patchSizes[id], 0);
                const excess = Math.max(0, resultingSize - patchLimits[biome]);
                return { r, c, excess, score: random() * 3 +
                    (similar ? 1.2 : 0) + (similar === 2 ? 0.3 : 0) +
                    (biome === 'hill' && mountains ? 0.5 : 0) };
            }).sort((a, b) => a.excess - b.excess || b.score - a.score);
            let placed = false;
            for (const { r, c } of ranked) {
                biomes[r][c] = biome;
                if (biome !== 'mountain' || connected()) {
                    placed = true;
                    break;
                }
                biomes[r][c] = 'plains';
            }
            if (!placed) break;
        }
    }
    return biomes;
}

function castlePreservesLandPaths(board, row, column, map) {
    const open = new Set(map.cells.filter(cell => map.provinceCells[cell.id] >= 0 &&
        cell.id !== row * map.size + column &&
        !isTowerPiece(board[Math.floor(cell.id / map.size)][cell.id % map.size])).map(cell => cell.id));
    if (!open.size) return false;
    const queue = [open.values().next().value], seen = new Set(queue);
    for (let i = 0; i < queue.length; i++) {
        for (const id of map.cells[queue[i]].neighbors) {
            if (open.has(id) && !seen.has(id)) { seen.add(id); queue.push(id); }
        }
    }
    return seen.size === open.size;
}

// Place each player's selected roster in one castle in their starting province.
function generatePlayerPieces(playerIdx, random = Math.random, board = gameState.board,
    boardSize = gameState.boardSize, progressionMode = gameState.progressionMode,
    province = [0, 3, 15, 12][playerIdx], startingArmy = gameState.startingArmy, extra = false,
    map = null) {
    const coords = [];
    for (let r = 0; r < boardSize; r++) {
        for (let c = 0; c < boardSize; c++) {
            if (getProvinceIndex(r, c, boardSize, map) === province && !board[r][c]) coords.push([r, c]);
        }
    }
    for (let i = coords.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [coords[i], coords[j]] = [coords[j], coords[i]];
    }
    if (!coords.length) {
        throw new Error(`No free square for player ${playerIdx + 1}'s castle in its starting province`);
    }

    const coordinate = map?.mapShape === 'irregular-mainland'
        ? coords.find(([r, c]) => castlePreservesLandPaths(board, r, c, map)) : coords[0];
    if (!coordinate) throw new ProvinceGenerationError('No castle position preserves mainland paths. Try another map seed.');
    const [r, c] = coordinate;
    board[r][c] = extra
        ? createStartingProvinceCastle(playerIdx, province, random, progressionMode)
        : createPlayerCastle(playerIdx, random, progressionMode, startingArmy);
}

function createStartingProvinceCastle(playerIdx, province, random, progressionMode) {
    const pieceId = `p${playerIdx + 1}_province_${province}`;
    const type = random() < 0.5 ? 'n' : 'p';
    return {
        id: pieceId,
        player: playerIdx + 1,
        type: 'r',
        contents: ['r', type].map((unitType, index) => createUnit(
            playerIdx + 1, unitType, `${pieceId}::unit::${index}`,
            `${PLAYER_CODES[playerIdx]}${unitType}_province_${province + 1}`,
            randomLevel(random, progressionMode), randomLevel(random, progressionMode)))
    };
}

function createPlayerCastle(playerIdx, random, progressionMode, startingArmy = gameState.startingArmy) {
    const pieceId = `p${playerIdx + 1}_castle`;
    const pieceTypes = Array.isArray(startingArmy) ? startingArmy : STARTING_ARMY_PRESETS[startingArmy];
    if (!pieceTypes) throw new Error(`Unsupported starting army: ${startingArmy}`);
    const typeCounts = {};
    const contents = pieceTypes.map((unitSpec, unitIndex) => {
        const pieceType = unitSpec.type;
        typeCounts[pieceType] = (typeCounts[pieceType] || 0) + 1;
        const unitName = `${PLAYER_CODES[playerIdx]}${pieceType}${typeCounts[pieceType]}`;
        const unit = createUnit(
            playerIdx + 1,
            pieceType,
            `${pieceId}::unit::${unitIndex}`,
            unitName,
            randomLevel(random, progressionMode),
            randomLevel(random, progressionMode)
        );
        if (unitSpec.pawnWeapon) unit.pawnWeapon = unitSpec.pawnWeapon;
        return unit;
    });
    return {
        id: pieceId,
        player: playerIdx + 1,
        type: 'r',
        contents
    };
}

function generateRebelPieces(random, board, boardSize, map = null) {
    for (let provinceRow = 0; provinceRow < 4; provinceRow++) {
        for (let provinceColumn = 0; provinceColumn < 4; provinceColumn++) {
            const available = [];
            let hasCastle = false;
            for (let r = 0; r < boardSize; r++) {
                for (let c = 0; c < boardSize; c++) {
                    if (getProvinceIndex(r, c, boardSize, map) !== provinceRow * 4 + provinceColumn) continue;
                    if (isTowerPiece(board[r][c])) hasCastle = true;
                    if (!board[r][c]) available.push([r, c]);
                }
            }
            if (hasCastle) continue;
            if (!available.length) {
                throw new Error(`No free square for a rebel castle in province ${provinceRow * 4 + provinceColumn + 1}`);
            }
            const castleCandidates = map?.mapShape === 'irregular-mainland'
                ? available.flatMap(([r, c], index) => castlePreservesLandPaths(board, r, c, map) ? [index] : [])
                : available.map((_, index) => index);
            if (!castleCandidates.length) {
                throw new ProvinceGenerationError('No rebel castle position preserves mainland paths. Try another map seed.');
            }
            const castleIndex = castleCandidates[Math.floor(random() * castleCandidates.length)];
            const [r, c] = available.splice(castleIndex, 1)[0];
            const id = `rebel_castle_${provinceRow * 4 + provinceColumn + 1}`;
            board[r][c] = {
                id,
                player: REBEL_PLAYER_ID,
                type: 'r',
                contents: [
                    createUnit(REBEL_PLAYER_ID, 'r', `${id}::tower`, `Rr${provinceRow * 4 + provinceColumn + 1}`),
                    createUnit(REBEL_PLAYER_ID, 'p', `${id}::pawn`, `Rp${provinceRow * 4 + provinceColumn + 1}`)
                ]
            };
            if (!available.length) {
                throw new Error(`No free square for a rebel pawn outside the castle in province ${provinceRow * 4 + provinceColumn + 1}`);
            }
            const [pawnRow, pawnColumn] = available[Math.floor(random() * available.length)];
            const pawnId = `rebel_roamer_${provinceRow * 4 + provinceColumn + 1}`;
            board[pawnRow][pawnColumn] = {
                id: pawnId,
                player: REBEL_PLAYER_ID,
                type: 'p',
                contents: [createUnit(REBEL_PLAYER_ID, 'p', `${pawnId}::pawn`, 'Rebel pawn')]
            };
        }
    }
}

class ResourceBalanceError extends Error {}

function getResourceQuadrant(province, map = null) {
    if (map?.distribution === 'realistic' || map?.mapShape === 'irregular-mainland') {
        const members = map.cells.filter(cell => map.provinceCells[cell.id] === province);
        const x = members.reduce((sum, cell) => sum + cell.center.x, 0) / members.length;
        const y = members.reduce((sum, cell) => sum + cell.center.y, 0) / members.length;
        return (y >= map.size / 2 ? 2 : 0) + (x >= map.size / 2 ? 1 : 0);
    }
    return Math.floor(province / 8) * 2 + Math.floor((province % 4) / 2);
}

function generateProvinceResources(board, mode, random, balance = 'off', resourceCapitals = false, map = null) {
    const config = RESOURCE_MODES[mode];
    if (!config) throw new Error(`Unsupported resource mode: ${mode}`);
    if (!['off', 'allow-empty', 'require-all', 'all-100', 'tiered'].includes(balance)) {
        throw new Error(`Unsupported resource balance: ${balance}`);
    }
    const rebels = new Set();
    const nonRebels = new Set();
    board.forEach((row, r) => row.forEach((piece, c) => {
        if (!isTowerPiece(piece)) return;
        (piece.player === REBEL_PLAYER_ID ? rebels : nonRebels)
            .add(getProvinceIndex(r, c, board.length, map));
    }));
    const shuffle = values => {
        for (let i = values.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [values[i], values[j]] = [values[j], values[i]];
        }
        return values;
    };
    const rebelProvinces = [...rebels].filter(province => !nonRebels.has(province));
    const capitals = resourceCapitals
        ? getProvinceOwners(board, map).flatMap((owner, province) => owner ? [province] : [])
        : [];
    const provinces = mode === '16'
        ? Array.from({ length: 16 }, (_, province) => province)
        : shuffle([...rebelProvinces, ...capitals]);
    const count = mode === '8' ? Math.max(0, rebelProvinces.length - 4)
        : mode === '16' ? 16 : rebelProvinces.length;
    let selected = provinces.slice(0, count);
    if (balance === 'require-all') {
        const firstInQuadrant = Array.from({ length: 4 }, (_, quadrant) =>
            provinces.find(province => getResourceQuadrant(province, map) === quadrant));
        if (count < 4 || firstInQuadrant.some(province => province === undefined)) {
            throw new ResourceBalanceError('Cannot place a resource in every quadrant with this map and resource mode. Change the placement, resource mode, capital-resource setting, or balance option.');
        }
        const required = new Set(firstInQuadrant);
        selected = [...firstInQuadrant, ...provinces.filter(province => !required.has(province))
            .slice(0, count - 4)];
        shuffle(selected);
    }
    // Largest remainders preserve proportions; shuffled ties avoid favoring a type.
    const scale = (weights, targetCount) => {
        const total = weights.reduce((sum, weight) => sum + weight, 0);
        const shares = shuffle(weights.map((weight, index) => {
            const exact = weight * targetCount / total;
            return { index, count: Math.floor(exact), fraction: exact % 1 };
        })).sort((a, b) => b.fraction - a.fraction);
        const remaining = targetCount - shares.reduce((sum, share) => sum + share.count, 0);
        shares.forEach((share, index) => { if (index < remaining) share.count++; });
        return shuffle(shares.flatMap(share => Array(share.count).fill(share.index)));
    };
    const stoneIndex = RESOURCE_TYPES.findIndex(resource => resource.key === 'stone');
    const nonStoneCounts = config.counts.filter((_, index) => index !== stoneIndex);
    const types = count > 0
        ? [...scale(nonStoneCounts, count - 1), ...Array(1).fill(stoneIndex)]
        : [];
    shuffle(types);
    const tieredChances = balance === 'tiered'
        ? shuffle(selected.map((_, index) => index < 3 ? 100 : index < 8 ? 50 : 20))
        : null;
    const resources = Array(16).fill(null);
    selected.forEach((province, index) => {
        resources[province] = {
            type: RESOURCE_TYPES[types[index]].key,
            productionChance: balance === 'off' ? 5 + Math.floor(random() * 91)
                : balance === 'all-100' ? 100
                    : balance === 'tiered' ? tieredChances[index] : 5
        };
    });
    if (balance === 'allow-empty' || balance === 'require-all') {
        for (let quadrant = 0; quadrant < 4; quadrant++) {
            const group = shuffle(selected.filter(province => getResourceQuadrant(province, map) === quadrant));
            if (!group.length) continue;
            let remaining = 25 - group.length * 5;
            group.forEach((province, index) => {
                const extra = index === group.length - 1
                    ? remaining : Math.floor(random() * (remaining + 1));
                resources[province].productionChance += extra;
                remaining -= extra;
            });
        }
    }
    return resources;
}

function positionProvinceResources(resources, biomes, random, generatedBoard = null, map = null) {
    const size = biomes.length;
    resources.forEach((resource, province) => {
        if (!resource) return;
        const candidates = [];
        for (let row = 0; row < size; row++) {
            for (let column = 0; column < size; column++) {
                if (getProvinceIndex(row, column, size, map) !== province) continue;
                const piece = generatedBoard?.[row][column];
                if (biomes[row][column] !== 'mountain' &&
                    !(piece?.player === REBEL_PLAYER_ID && isTowerPiece(piece))) {
                    candidates.push([row, column]);
                }
            }
        }
        if (!candidates.length) {
            throw new Error(`No non-mountain square for resource in province ${province + 1}`);
        }
        [resource.row, resource.column] = candidates[Math.floor(random() * candidates.length)];
    });
    return resources;
}

function createStartingBoard(activePlayers, boardSize, seed, customBoard = null,
    progressionMode = gameState.progressionMode, resourceMode = gameState.resourceMode,
    resourceBalance = gameState.resourceBalance, resourceCapitals = gameState.resourceCapitals,
    customMap = null, startingPosition = 'corner', startingArmy = gameState.startingArmy,
    startingProvinceCount = gameState.startingProvinceCount,
    provinceDistribution = gameState.provinceDistribution || 'legacy',
    provinceSizeVariety = gameState.provinceSizeVariety || 'same',
    riversEnabled = false, seaEnabled = gameState.seaEnabled ?? true,
    seaShape = gameState.seaShape || 'island', mapShape = gameState.mapShape || 'square') {
    provinceDistribution ||= 'legacy';
    provinceSizeVariety ||= 'same';
    if (customMap) {
        seaEnabled = customMap.seaEnabled ?? false;
        seaShape = customMap.seaShape ?? 'island';
        mapShape = customMap.mapShape ?? 'square';
    }
    if (typeof seaEnabled !== 'boolean' || !['island', 'peninsula'].includes(seaShape) ||
        !['square', 'irregular-mainland'].includes(mapShape)) {
        throw new Error('Invalid Sea settings.');
    }
    const limit = getStartingPlayerLimit(customBoard ? 'custom' : startingPosition, startingProvinceCount);
    if (activePlayers.length > PLAYERS.length && activePlayers.slice(PLAYERS.length).some(Boolean) ||
        activePlayers.filter(Boolean).length > limit ||
        (!customBoard && startingPosition === 'corner' && activePlayers.slice(4).some(Boolean))) {
        throw new Error(`This starting position supports at most ${limit} players.`);
    }
    resourceCapitals = resourceMode === '16' || resourceCapitals;
    const random = createSeededRandom(seed);
    const map = getTerritoryMap(boardSize, seed, provinceDistribution, provinceSizeVariety, false, seaShape, mapShape);
    const board = customBoard
        ? cloneSetupBoard(customBoard)
        : Array(boardSize).fill(null).map(() => Array(boardSize).fill(null));
    if (!customBoard) {
        const provinces = Array.from({ length: 16 }, (_, index) => index);
        if (startingPosition === 'random') {
            for (let i = provinces.length - 1; i > 0; i--) {
                const j = Math.floor(random() * (i + 1));
                [provinces[i], provinces[j]] = [provinces[j], provinces[i]];
            }
        }
        let nextExtraProvince = activePlayers.filter(Boolean).length;
        let capitalIndex = 0;
        for (let p = 0; p < PLAYERS.length; p++) {
            if (activePlayers[p] && startingPosition !== 'agreement') {
                generatePlayerPieces(p, random, board, boardSize, progressionMode,
                    startingPosition === 'random' ? provinces[capitalIndex++] : undefined, startingArmy, false, map);
            }
        }
        for (let p = 0; p < PLAYERS.length; p++) {
            if (!activePlayers[p] || startingPosition === 'agreement') continue;
            const corner = [0, 3, 15, 12][p];
            const adjacent = [corner + (p < 2 ? 4 : -4),
                corner + (p === 0 || p === 3 ? 1 : -1),
                corner + (p < 2 ? 4 : -4) + (p === 0 || p === 3 ? 1 : -1)];
            for (let i = 0; i < startingProvinceCount - 1; i++) {
                const owned = getProvinceOwners(board, map);
                const candidates = provinces.filter(province => owned[province] === null &&
                    map.provinceNeighbors[province].some(neighbor => owned[neighbor] === p + 1));
                if ((provinceDistribution === 'realistic' || mapShape === 'irregular-mainland') && !candidates.length) {
                    const available = provinces.filter(province => owned[province] === null);
                    const distance = province => Math.min(...owned.flatMap((owner, index) =>
                        owner === p + 1 ? [getProvinceDistance(index, province, map)] : []));
                    const nearest = Math.min(...available.map(distance));
                    candidates.push(...available.filter(province => distance(province) === nearest));
                }
                const province = startingPosition === 'random'
                    ? provinces[nextExtraProvince++]
                    : provinceDistribution === 'realistic' || mapShape === 'irregular-mainland'
                    ? candidates[Math.floor(random() * candidates.length)]
                    : adjacent.splice(Math.floor(random() * adjacent.length), 1)[0];
                if (province === undefined) throw new Error('No adjacent starting province available. Try another seed.');
                generatePlayerPieces(p, random, board, boardSize, progressionMode,
                    province, startingArmy, true, map);
            }
        }
        generateRebelPieces(random, board, boardSize, map);
    }
    if (board.some((row, r) => row.some((piece, c) => piece && map.provinceCells[r * boardSize + c] < 0))) {
        throw new ProvinceGenerationError('Starting pieces cannot be placed on sea. Change the map seed or remove those pieces.');
    }
    if (customMap && !isValidCustomMap(customMap, boardSize, map)) {
        throw new Error('Invalid custom map.');
    }
    if (customMap && board.some((row, r) => row.some((piece, c) =>
        isTowerPiece(piece) && customMap.biomes[r][c] === 'river'))) {
        throw new Error('Towers cannot be placed on rivers.');
    }
    board.forEach((row, r) => row.forEach((piece, c) => {
        if (!isTowerPiece(piece)) return;
        const province = getProvinceIndex(r, c, boardSize, map);
        const directions = getTerritoryNeighbors(r, c, map)
            .map(([row, column]) => [row - r, column - c])
            .filter(([dr, dc]) =>
                getProvinceIndex(r + dr, c + dc, boardSize, map) === province &&
                (!customMap || customMap.biomes[r + dr][c + dc] !== 'mountain'));
        const gate = directions.length ? directions[Math.floor(random() * directions.length)] : null;
        getPieceContents(piece).filter(unit => getUnitType(unit) === 'r')
            .forEach(tower => {
                if (gate) tower.gate = [...gate];
                else delete tower.gate;
            });
    }));
    const biomes = customMap ? cloneSetupBoard(customMap.biomes) : generateBiomes(board, random, map);
    const provinceResources = customMap ? cloneSetupBoard(customMap.provinceResources)
        : positionProvinceResources(
            generateProvinceResources(board, resourceMode, random, resourceBalance, resourceCapitals, map),
            biomes, random, customBoard ? null : board, map);
    if (!customBoard && !customMap) {
        const roamers = board.flatMap((row, r) => row.flatMap((piece, c) =>
            piece?.id.startsWith('rebel_roamer_') ? [{ piece, r, c }] : []));
        roamers.forEach(({ piece, r, c }) => {
            const resource = provinceResources[getProvinceIndex(r, c, boardSize, map)];
            if (!resource) return;
            board[r][c] = null;
            board[resource.row][resource.column] = piece;
        });
    }
    if (riversEnabled && !customMap) {
        const riverRandom = createSeededRandom(`${seed}:rivers-v1`);
        generateRiverPaths(board, biomes, riverRandom, map).forEach(path =>
            path.forEach(([row, column]) => { biomes[row][column] = 'river'; }));
    }
    const fullMap = seaEnabled ? getTerritoryMap(boardSize, seed, provinceDistribution,
        provinceSizeVariety, true, seaShape, mapShape) : map;
    const seaBoard = Array(fullMap.cells.length - boardSize * boardSize).fill(null);
    return { board, biomes, resourceMode, resourceBalance, resourceCapitals, provinceResources,
        mapSeed: String(seed), provinceDistribution, provinceSizeVariety, seaEnabled, seaShape, seaBoard, mapShape };
}

function getInvalidCastleGateMessage(board) {
    for (let r = 0; r < board.length; r++) {
        for (let c = 0; c < board[r].length; c++) {
            if (isTowerPiece(board[r][c]) && !getTowerGate(board[r][c])) {
                return `Castle at row ${r + 1}, column ${c + 1} needs an adjacent non-mountain square in its province for its gate.`;
            }
        }
    }
    return '';
}

function initBoard(customBoard = null, boardSize = gameState.boardSize, seed = null, customMap = null) {
    if (!customBoard && !BOARD_SIZES.includes(boardSize)) {
        throw new Error(`Unsupported board size: ${boardSize}`);
    }
    clearResourceProductionAnimations();
    gameState.mapSeed = seed === null ? createRandomMapSeed() : String(seed);
    gameState.boardSize = customBoard ? customBoard.length : boardSize;
    const starting = createStartingBoard(
        gameState.activePlayers, gameState.boardSize, gameState.mapSeed, customBoard,
        gameState.progressionMode, gameState.resourceMode, gameState.resourceBalance,
        gameState.resourceCapitals, customMap, gameState.startingPosition, gameState.startingArmy,
        gameState.startingProvinceCount, gameState.provinceDistribution || 'legacy',
        gameState.provinceSizeVariety || 'same',
        gameState.riversEnabled, gameState.seaEnabled, gameState.seaShape, gameState.mapShape);
    const gateError = getInvalidCastleGateMessage(starting.board);
    if (gateError) throw new Error(gateError);
    gameState.seaEnabled = starting.seaEnabled;
    gameState.seaShape = starting.seaShape;
    gameState.mapShape = starting.mapShape;
    gameState.seaBoard = starting.seaBoard;
    gameState.board = starting.board;
    gameState.biomes = starting.biomes;
    gameState.provinceResources = starting.provinceResources;
    gameState.resourceCapitals = starting.resourceCapitals;
    gameState.resources = createResourceStockpiles();
    gameState.luckyCards = Array.from({ length: PLAYERS.length }, () => []);
    gameState.watchtowers = [];
    gameState.objectiveIntel = Array.from({ length: PLAYERS.length }, () => []);
    gameState.planningIntel = Array.from({ length: PLAYERS.length }, () => []);
    gameState.intelPlans = [];
    gameState.nextLuckyCardId = 1;
    gameState.immobilizedUntilRound = Array(PLAYERS.length).fill(0);
    gameState.forceMarch = Array.from({ length: PLAYERS.length }, () => []);
    gameState.provinceRecruitmentUsed = Array(16).fill(false);
    gameState.lastResourceProductionRound = null;
    gameState.eliminated = gameState.activePlayers.map(isSelected => !isSelected);
    gameState.hillHeld = [];
}

function renderMapPreview(container, starting, boardSize) {
    container.innerHTML = '';
    const map = getTerritoryMap(boardSize, starting.mapSeed,
        starting.provinceDistribution || 'legacy', starting.provinceSizeVariety || 'same',
        starting.seaEnabled === true, starting.seaShape || 'island', starting.mapShape || 'square');
    const displayMap = getRiverDisplayMap(map, starting.biomes);
    prepareTerritoryBoard(container, displayMap);
    const provinceOwners = getProvinceOwners(starting.board, map);
    for (const cell of map.cells) {
            const [r, c] = territoryIdToRef(cell.id, map);
            const isSea = r === boardSize || cell.biome === 'sea';
            const biome = isSea ? 'sea' : starting.biomes[r][c];
            const square = document.createElement('div');
            const isLight = (r + c) % 2 === 0;
            square.className = `square ${isLight ? 'sq-light' : 'sq-dark'} biome-${biome} map-preview-square`;
            const provinceOwner = isSea ? null : provinceOwners[getProvinceIndex(r, c, boardSize, map)];
            if (provinceOwner) square.classList.add(`zone-p${provinceOwner}`);
            positionTerritorySquare(square, r, c, displayMap);
            const piece = r === boardSize ? starting.seaBoard?.[c] : starting.board[r][c];
            if (isTowerPiece(piece)) {
                const marker = document.createElement('span');
                const player = getPlayerInfo(piece.player);
                marker.className = `map-preview-castle ${player.class}`;
                marker.setAttribute('aria-hidden', 'true');
                square.appendChild(marker);
            } else if (piece && piece.player === REBEL_PLAYER_ID) {
                const marker = document.createElement('span');
                marker.className = 'map-preview-pawn';
                marker.innerText = '♟';
                marker.setAttribute('aria-hidden', 'true');
                square.appendChild(marker);
            }
            square.title = `${biome}${piece
                ? ` · ${piece.player === REBEL_PLAYER_ID ? REBEL_PLAYER.name : `P${piece.player}`} ${isTowerPiece(piece) ? 'castle' : 'pawn'}` : ''}`;
            if (!isSea) renderProvinceResource(square, r, c, starting.provinceResources, boardSize,
                starting.biomes, false, map);
            container.appendChild(square);
    }
}

function createEmptySetupBoard(boardSize = gameState.boardSize) {
    return Array(boardSize).fill(null).map(() => Array(boardSize).fill(null));
}

function getCustomSetupPieceCount(player) {
    return gameState.customSetupBoard.flat().filter(piece => piece && piece.player === player)
        .reduce((count, piece) => count + getPieceContents(piece).length, 0);
}
