// Run with: node scripts/bot-benchmark.js [--seed NAME] [--samples N] [--size 12|16] [--baseline FILE]
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const modules = ['constants', 'models', 'game-state', 'diplomacy-rules', 'map-geometry',
    'board-utils', 'movement-rules', 'battle-rules', 'mission-rules', 'objective-rules',
    'retreat-rules', 'prisoner-rules', 'bot-observation', 'bot-players'];
const scenarioVersion = 1;

function createEngine() {
    const context = vm.createContext({ console });
    const hash = crypto.createHash('sha256');
    for (const name of modules) {
        const source = fs.readFileSync(path.join(root, 'js', `${name}.js`), 'utf8');
        hash.update(`${name}\0${source}\0`);
        vm.runInContext(source, context, { filename: `${name}.js` });
    }
    vm.runInContext(`
        const gameState = {};
        function logAction() {}
        function escapeHtml(value) { return String(value); }
    `, context);
    return { context, version: hash.digest('hex') };
}

function runScenario(context, seed, size, kind, unitType) {
    Object.assign(context, { scenarioSeed: seed, scenarioSize: size, scenarioKind: kind, scenarioUnit: unitType });
    return JSON.parse(vm.runInContext(`JSON.stringify((() => {
        const random = createSeededRandom(scenarioSeed);
        const size = scenarioSize;
        const map = getTerritoryMap(size, scenarioSeed, 'legacy', 'same');
        const source = [Math.floor(random() * size), Math.floor(random() * size)];
        const candidates = map.cells.flatMap((cell, id) => {
            const square = [Math.floor(id / size), id % size];
            const distance = getTerritoryDistance(source, square, map);
            const differentProvince = map.provinceCells[id] !== map.provinceCells[source[0] * size + source[1]];
            return distance >= 2 && distance <= 4 &&
                (scenarioKind !== 'hold-province' || differentProvince) ? [square] : [];
        });
        if (!candidates.length) throw new Error('No benchmark destination');
        const target = candidates[Math.floor(random() * candidates.length)];
        const mission = scenarioKind === 'hold-nearby'
            ? { kind: 'hold-nearby', square: target }
            : { kind: 'hold-province', province: map.provinceCells[target[0] * size + target[1]] };
        Object.assign(mission, { status: 'active', targetUnit: { id: 'traveller-unit' },
            required: 4, streak: 0, points: 2 });
        Object.assign(gameState, {
            boardSize: size, mapSeed: scenarioSeed, provinceDistribution: 'legacy',
            provinceSizeVariety: 'same', round: 1, phase: 'PLANNING', multiplayer: true,
            fogSight: 'small', turnIndex: 0,
            board: Array.from({ length: size }, () => Array(size).fill(null)),
            biomes: Array.from({ length: size }, () => Array(size).fill('plains')),
            activePlayers: [true, true, false, false], eliminated: [false, false, true, true],
            diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
            provinceResources: Array(16).fill(null),
            provinceFood: Array(16).fill(null), provinceFoodOwners: Array(16).fill(null),
            scores: [0, 0, 0, 0], resources: [{ food: 4, wood: 4 }, {}, {}, {}],
            showResourcesToOthers: false, objectives: [[], [], [], []],
            builderProgress: Array.from({ length: 4 }, () => ({ castles: [], resources: [] })),
            missionPoints: [0, 0, 0, 0], executionCounts: [0, 0, 0, 0],
            missionBatches: [{ startRound: 1, expiresRound: 12, missions: [mission],
                completedMissions: [] }, null, null, null],
            luckyCards: [[], [], [], []], objectiveIntel: [[], [], [], []],
            plans: [[], [], [], []], forceMarch: [[], [], [], []],
            retreating: [[], [], [], []], deadPieces: [[], [], [], []], sieges: []
        });
        gameState.board[source[0]][source[1]] = {
            id: 'traveller', player: 1, type: scenarioUnit,
            contents: [{ id: 'traveller-unit', player: 1, type: scenarioUnit }]
        };
        let moves = 0;
        let completionRound = null;
        for (let round = 1; round <= 12; round++) {
            gameState.round = round;
            const orders = BotPlayers.plan(getBotObservation(1));
            if (orders.length > 1) throw new Error('Unexpected multiple orders in isolated scenario');
            const order = orders[0];
            if (order) {
                const from = order.from;
                const to = order.to;
                const piece = gameState.board[from[0]]?.[from[1]];
                if (!piece || piece.id !== 'traveller' || order.pieceId !== piece.id ||
                    order.isUnmerge || order.prisonerAction || order.siegeAssault || order.siegeCancel ||
                    gameState.board[to[0]]?.[to[1]] ||
                    !getTerritoryNeighbors(from[0], from[1], map).some(square =>
                        square[0] === to[0] && square[1] === to[1]) ||
                    scenarioUnit === 'p' && round % 2 === 0) {
                    throw new Error('Unsupported or invalid order in isolated scenario: ' + JSON.stringify(order));
                }
                gameState.board[from[0]][from[1]] = null;
                gameState.board[to[0]][to[1]] = piece;
                moves++;
            }
            updateMissionProgress(round);
            if (gameState.missionPoints[0]) {
                completionRound = round;
                break;
            }
        }
        return { seed: scenarioSeed, kind: scenarioKind, unitType: scenarioUnit,
            source, target, completed: completionRound !== null, completionRound, moves,
            missionPoints: gameState.missionPoints[0] };
    })())`, context));
}

function summarize(results) {
    const completed = results.filter(result => result.completed).length;
    const rate = completed / results.length;
    const cases = {};
    for (const kind of ['hold-nearby', 'hold-province']) {
        for (const unitType of ['n', 'p']) {
            const group = results.filter(result => result.kind === kind && result.unitType === unitType);
            const successes = group.filter(result => result.completed).length;
            const p = successes / group.length;
            const z = 1.96;
            const denominator = 1 + z * z / group.length;
            const center = (p + z * z / (2 * group.length)) / denominator;
            const margin = z * Math.sqrt(p * (1 - p) / group.length +
                z * z / (4 * group.length ** 2)) / denominator;
            cases[`${kind}:${unitType}`] = { samples: group.length, completed: successes,
                completionRate: p, wilson95: [Math.max(0, center - margin), Math.min(1, center + margin)] };
        }
    }
    return {
        samples: results.length, completed, completionRate: rate,
        meanMissionPoints: results.reduce((sum, result) => sum + result.missionPoints, 0) / results.length,
        meanMoves: results.reduce((sum, result) => sum + result.moves, 0) / results.length,
        cases
    };
}

function benchmark({ seed = 'benchmark', samples = 10, size = 12 } = {}) {
    if (typeof seed !== 'string' || !seed || !Number.isSafeInteger(samples) || samples < 1 ||
        samples > 1000 || ![12, 16].includes(size)) throw new Error('Invalid benchmark configuration');
    const { context, version } = createEngine();
    const results = [];
    for (let index = 0; index < samples; index++) {
        for (const kind of ['hold-nearby', 'hold-province']) {
            for (const unitType of ['n', 'p']) {
                results.push(runScenario(context, `${seed}:${index}`, size, kind, unitType));
            }
        }
    }
    return { schemaVersion: 1, scenarioVersion, seed, samplesPerCase: samples, boardSize: size,
        players: 2, botVersion: version,
        limitations: 'Isolated single-bot mission scenarios; moves are simulated, not host-sanitized or resolved. No opposing bot, battles, economy, diplomacy or win rate.',
        summary: summarize(results), results };
}

function compare(current, baseline) {
    if (baseline.schemaVersion !== current.schemaVersion || baseline.scenarioVersion !== current.scenarioVersion ||
        baseline.seed !== current.seed || baseline.samplesPerCase !== current.samplesPerCase ||
        baseline.boardSize !== current.boardSize || !Array.isArray(baseline.results) ||
        baseline.results.length !== current.results.length) {
        throw new Error('Baseline configuration does not match the current run');
    }
    let improved = 0;
    let regressed = 0;
    let faster = 0;
    let slower = 0;
    let moveChange = 0;
    for (let index = 0; index < current.results.length; index++) {
        const a = current.results[index];
        const b = baseline.results[index];
        if (a.seed !== b.seed || a.kind !== b.kind || a.unitType !== b.unitType ||
            JSON.stringify(a.source) !== JSON.stringify(b.source) ||
            JSON.stringify(a.target) !== JSON.stringify(b.target) || typeof b.completed !== 'boolean' ||
            !Number.isInteger(b.moves) || b.moves < 0 ||
            (b.completed ? !Number.isInteger(b.completionRound) ||
                b.completionRound < 1 || b.completionRound > 12 : b.completionRound !== null)) {
            throw new Error(`Baseline scenario mismatch at index ${index}`);
        }
        if (a.completed && !b.completed) improved++;
        if (!a.completed && b.completed) regressed++;
        if (a.completed && b.completed) {
            if (a.completionRound < b.completionRound) faster++;
            if (a.completionRound > b.completionRound) slower++;
        }
        moveChange += a.moves - b.moves;
    }
    return { baselineBotVersion: baseline.botVersion, improved, regressed,
        unchanged: current.results.length - improved - regressed, faster, slower, moveChange };
}

function main(args) {
    const options = {};
    for (let i = 0; i < args.length; i += 2) {
        const key = args[i];
        const value = args[i + 1];
        if (!['--seed', '--samples', '--size', '--baseline'].includes(key) || !value) {
            throw new Error(`Invalid argument: ${key}`);
        }
        if (key === '--seed') options.seed = value;
        if (key === '--samples') options.samples = Number(value);
        if (key === '--size') options.size = Number(value);
        if (key === '--baseline') options.baseline = value;
    }
    const result = benchmark(options);
    if (options.baseline) result.comparison = compare(result, JSON.parse(fs.readFileSync(options.baseline, 'utf8')));
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

if (require.main === module) {
    try {
        main(process.argv.slice(2));
    } catch (error) {
        console.error(`Bot benchmark failed: ${error.message}`);
        process.exitCode = 1;
    }
}

module.exports = { benchmark, compare };
