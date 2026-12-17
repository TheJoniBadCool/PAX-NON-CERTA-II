// Run with: gjs tests/multiplayer-turns.js
const { GLib } = imports.gi;
const decoder = new TextDecoder();
const [, bytes] = GLib.file_get_contents('js/multiplayer.js');
const source = decoder.decode(bytes);
function readSource(path) {
    const [, contents] = GLib.file_get_contents(path);
    return decoder.decode(contents);
}

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

function element() {
    const handlers = {};
    const classes = new Set();
    return {
        handlers, style: {}, value: '', checked: false, innerText: '', innerHTML: '', disabled: false,
        children: [],
        firstElementChild: { innerText: '' },
        querySelector() { return this.firstElementChild; },
        classList: {
            add: value => classes.add(value),
            remove: value => classes.delete(value),
            contains: value => classes.has(value),
            toggle: (value, force) => force ? classes.add(value) : classes.delete(value)
        },
        addEventListener: (event, handler) => { handlers[event] = handler; },
        reportValidity() {
            const number = Number(this.value);
            return this.value !== '' && Number.isSafeInteger(number) &&
                (this.isDefeat ? number < 0 : number > 0);
        },
        append(...items) { this.children.push(...items); },
        appendChild(item) { this.children.push(item); }, remove() {},
        setAttribute(name, value) { this[name] = value; }
    };
}

const elements = new Map();
const playerColorProperties = new Map();
const defaultProgression = { value: 'zero', checked: true };
const document = {
    documentElement: { style: { setProperty: (name, value) => playerColorProperties.set(name, value) } },
    getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
    },
    createElement() { return element(); },
    querySelector(selector) {
        if (selector === 'input[name="mp-progression"]:checked') {
            return defaultProgression.checked ? defaultProgression : null;
        }
        if (selector === 'input[name="mp-progression"][value="zero"]') return defaultProgression;
        return null;
    },
    querySelectorAll() { return []; },
    body: element()
};

class FakeConnection {
    constructor(user) { this.remoteUserId = user; this.open = true; this.handlers = {}; this.sent = []; }
    on(event, handler) { this.handlers[event] = handler; }
    emit(event, value) { if (this.handlers[event]) this.handlers[event](value); }
    send(message) { this.sent.push(message); return Promise.resolve(true); }
    close() { this.open = false; this.emit('close'); }
}

let relay;
let savedTurn;
let finishSave;
let finishIntercept;
let failIntercept;
let interceptCall;
let nextTimeoutId = 0;
const scheduledTimeouts = [];
class PaxRelay {
    constructor() {
        relay = this;
        this.userId = 'host-id';
        this.handlers = {};
        Promise.resolve().then(() => this.handlers.open());
    }
    on(event, handler) { this.handlers[event] = handler; }
    connect() {
        this.connection = new FakeConnection('host-id');
        return this.connection;
    }
    rpc(name, args) {
        if (name === 'pax_send_private') {
            this.privateSent = args;
            return Promise.resolve();
        }
        if (name === 'pax_activate_intercept') {
            interceptCall = args;
            return new Promise((resolve, reject) => { finishIntercept = resolve; failIntercept = reject; });
        }
        if (name === 'pax_advance_intercept_round') {
            this.interceptRound = args;
            return Promise.resolve();
        }
        assert(name === 'pax_host_turn', 'Host must persist its plan');
        savedTurn = args;
        return new Promise(resolve => { finishSave = resolve; });
    }
    destroy() {
        this.destroyed = true;
        if (this.connection) this.connection.close();
    }
}

const state = {
    provinceDistribution: 'legacy', provinceSizeVariety: 'same',
    board: [], eliminated: [false, false, true, true], plans: [[], [], [], []],
    movementPaths: [[], [], [], []],
    retreating: [[], [], [], []],
    committed: [false, false, false, false], phase: 'PLANNING', round: 1, boardSize: 16,
    planningIntel: [[], [], [], []], intelPlans: [],
    objectives: [
        [{ label: 'Host secret', points: 4 }],
        [{ label: 'Guest secret', points: 3 }], [], []
    ],
    scores: [0, 0, 0, 0]
};
state.resourceMode = '8';
state.capitalTowerIds = [null, null, null, null];
state.horde = [false, false, false, false];
state.deadPieces = [[], [], [], []];
state.executionCounts = [0, 0, 0, 0];
state.luckyCards = [[], [], [], []];
state.objectiveIntel = [[], [], [], []];
state.nextLuckyCardId = 1;
state.immobilizedUntilRound = [0, 0, 0, 0];
state.forceMarch = [[], [], [], []];
state.resourceBalance = 'off';
state.resourceProductionInterval = 1;
state.provinceResources = [{ type: 'gold', productionChance: 75 }];
state.resources = [{ gold: 99 }, { gold: 3 }, { gold: 0 }, { gold: 0 }];
state.lastResourceProductionRound = 4;
state.provinceFood = [4, ...Array(15).fill(null)];
state.provinceFoodOwners = [2, ...Array(15).fill(null)];
state.lastProvinceFoodRound = 4;
let resolutions = 0;
let captureRequest;
let refillRequest;
let prisonerRequest;
let spoilsRequest;
let battleCardRequest;
let starts = 0;
let customColorRefreshes = 0;
let failMatchStart = false;
let agreementsFinished = 0;
let now = 100000;
const ctx = {
    document, PaxRelay,
    Date: { now: () => now },
    BOARD_SIZES: [12, 16],
    REBEL_PLAYER_ID: 0,
    getStartingPlayerLimit(mode, count) {
        if (mode === 'custom') return 16;
        if (mode === 'corner' && count > 4) throw new Error('Corner Position supports at most 4 starting provinces.');
        return mode === 'corner' ? 4 : Math.floor(16 / count);
    },
    RESOURCE_TYPES: ['horse', 'food', 'wood', 'metal', 'gold', 'stone'].map(key => ({ key })),
    crypto: { getRandomValues: bytes => bytes.fill(1) },
    window: { addEventListener() {} },
    MutationObserver: class { observe() {} },
    setTimeout(callback, delay) {
        const timeout = { id: ++nextTimeoutId, callback, delay, cleared: false };
        scheduledTimeouts.push(timeout);
        return timeout.id;
    },
    clearTimeout(id) {
        const timeout = scheduledTimeouts.find(entry => entry.id === id);
        if (timeout) timeout.cleared = true;
    },
    console: { error() {}, warn() {} },
    PLAYERS: Array.from({ length: 16 }, (_, index) => index + 1).map(id => ({
        id, name: `Player ${id}`, colorName: `Color ${id}`, color: 'red'
    })),
    gameState: state,
    customMapPreview: null,
    refreshCustomMapPreview() {},
    customSetupStatusEl: element(),
    mainMenuModal: element(), playerSelectionModal: element(), customSetupModal: element(),
    clashOverlay: element(), battleLogEl: element(),
    clashResult: element(), battleRollsEl: element(), battleTargetSquare: null,
    mergePrompt: element(), pieceTooltip: element(), btnMergeConfirm: element(),
    btnFinishPlan: element(), btnRestart: element(), activePlayerDescEl: element(),
    hintTextEl: element(), btnStartBattle: element(), btnProceedBattle: element(),
    renderBattleLuckyCards() {}, clearBattleTarget() {},
    renderMercenaryPanel() {},
    renderMercenaryButton() {},
    useBattleLuckyCard(player, cardId, battleId) {
        battleCardRequest = { player, cardId, battleId };
        return null;
    },
    startNewGame(players, board, size, seed, map, startingPosition = 'corner') {
        if (failMatchStart) throw new Error('test initialization failure');
        starts++;
        state.activePlayers = players;
        state.board = board ? JSON.parse(JSON.stringify(board)) :
            Array.from({ length: 16 }, () => Array(16).fill(null));
        if (!board) state.board[0][0] = { id: 'guest-piece', player: 2, type: 'p' };
        if (map) {
            state.biomes = JSON.parse(JSON.stringify(map.biomes));
            state.provinceResources = JSON.parse(JSON.stringify(map.provinceResources));
        }
        state.plans = [[], [], [], []];
        state.movementPaths = [[], [], [], []];
        state.eliminated = [false, false, true, true];
        state.phase = startingPosition === 'agreement' ? 'STARTING_POSITION' : 'PLANNING';
        state.startingPosition = startingPosition;
        state.startingProvinces = [null, null, null, null];
        state.startingProvinceExtras = [[], [], [], []];
        state.startingConfirmed = [false, false, false, false];
        state.diplomacy = ctx.createDiplomacyState();
        state.resourceTrades = [];
        state.nextResourceTradeId = 1;
        state.luckyCards = [[], [], [], []];
        state.nextLuckyCardId = 1;
        state.immobilizedUntilRound = [0, 0, 0, 0];
        state.forceMarch = [[], [], [], []];
    },
    updatePlayerCards() {}, renderBoard() {}, logAction() {}, showPlayerSelection() {},
    showCustomSetup(players, board, map) {
        state.activePlayers = players;
        state.customSetupBoard = board || Array.from({ length: 16 }, () => Array(16).fill(null));
        ctx.customMapPreview = map
            ? { seed: 'painted-map', starting: JSON.parse(JSON.stringify(map)) } : null;
        ctx.customSetupModal.classList.remove('hidden');
    },
    isTowerGateMove: () => true, canMoveWholePiece: () => true, getSiegeAtSquare: () => null,
    isAdjacentSquare: new Function('gameState', `${readSource('js/map-geometry.js')}
        return (from, to) => getTerritoryDistance(from, to) === 1;`)(state),
    getSiegeForAttacker: () => null,
    isPawnRestTurn: () => state.round % 2 === 0, hasPlayerResources: () => true,
    hasForceMarchAllowance: () => false,
    getForceMarchToken(player, pieceId) {
        return state.forceMarch[player - 1].find(token => token.pieceId === pieceId);
    },
    pieceHasRestingUnits(piece, plans = []) {
        return ctx.getPlannedPieceContents(piece, plans).some(unit =>
            unit.type === 'p' || ctx.isPrisoner(unit));
    },
    spendForceMarchPlan(player, plan) {
        plan.filter(entry => entry.forceMarch).forEach(entry => {
            const token = state.forceMarch[player - 1].find(item => item.pieceId === entry.pieceId);
            if (token) token.used = true;
        });
    },
    isEliminatedPiece: piece => Boolean(state.eliminated[piece.player - 1]),
    createRandomMapSeed: () => 'test-seed',
    createStartingBoard: () => ({ board: [], biomes: [] }),
    renderMapPreview() {},
    renderCustomSetupPlayers() { customColorRefreshes++; },
    renderStartingPositionSelection() {},
    finishStartingPositionSelection() {
        assert(ctx.allStartingProvincesConfirmed(), 'All players must confirm before agreement completes');
        agreementsFinished++;
        state.phase = 'PLANNING';
    },
    isPassableSquare: (r, c) => state.biomes?.[r]?.[c] !== 'mountain',
    getVisiblePiece: (r, c, player) => {
        const pieces = ctx.getSquarePieces(state.board[r][c]);
        return pieces.find(piece => piece.player === player) || pieces[0] || null;
    },
    getVisiblePieces: (r, c) => ctx.getSquarePieces(state.board[r][c]),
    getPieceContents: piece => piece.contents || [{ id: 'unit', type: 'p' }],
    canUnitsTarget: () => true, isPrisoner: () => false,
    renderCaptureChoices() {}, renderAlliedSpoils() {},
    refillProvinceFood(player, province) {
        refillRequest = { player, province };
        state.provinceFood[province]++;
        return true;
    },
    decideCapture(player, captureId, unitId, fate) {
        captureRequest = { player, captureId, unitId, fate };
        return player === 2;
    },
    decideAlliedSpoils(player, id, action, target) {
        spoilsRequest = { player, id, action, target };
        return player === 2;
    },
    managePrisoner(player, unitId, action) {
        prisonerRequest = { player, unitId, action };
        return player === 2;
    },
    resolveAllMoves() { resolutions++; state.phase = 'RESOLVING'; return Promise.resolve(); }
};
Object.assign(ctx, new Function('ctx', `with (ctx) {
    ${readSource('js/planning-timer.js')}
    return { PlanningTimer };
}`)(ctx));
Object.assign(ctx, new Function('ctx', `with (ctx) {
    ${readSource('js/game-state.js')}
    ${readSource('js/diplomacy-rules.js')}
    return { readScoreThresholds, isMercenaryActionBlocked, isPlayerImmobilized, createDiplomacyState, getDiplomacyPair, getPendingAllianceRequests, applyDiplomacyAction,
        getPendingResourceTrades, hasPendingPlayerRequests, applyResourceTradeAction };
}`)(ctx));
state.diplomacy = ctx.createDiplomacyState();
Object.assign(ctx, new Function('ctx', `with (ctx) {
    ${readSource('js/starting-position.js')}
    return { chooseStartingProvince, confirmStartingProvince, allStartingProvincesConfirmed,
        getStartingProvinceChoices, hasRequiredStartingProvinces, pickBotStartingProvince };
}`)(ctx));
Object.assign(ctx, new Function('ctx', `with (ctx) {
    ${readSource('js/setup-utils.js')}
    return { isValidSavedSetup, cloneSetupBoard, updateCapitalResourceOption,
        initializeCustomSeaSettings, readSeaSetupSettings };
}`)(ctx));
Object.assign(ctx, new Function('ctx', `with (ctx) {
    ${readSource('js/map-geometry.js')}
    ${readSource('js/board-utils.js')}
    return { towersAreSpaced, getProvinceResources, getProvinceIndex, isTowerPiece,
        getProvinceSizeRange, ProvinceGenerationError, getLegacyProvinceIndex,
        cloneBoardWithoutResourceStores, stripResourceStore, stripResourceStoresFromPlan, getBiome,
        getTerritoryNeighbors, getTerritoryMap, getProvinceDistance,
        isValidTerritoryReference, territoryRefToId, territoryIdToRef,
        getTerritoryDistance, getTerritoriesInRange };
}`)({
    gameState: state,
    REBEL_PLAYER_ID: 0,
    getPieceContents: piece => piece.contents,
    getUnitType: unit => unit.type
}));
Object.assign(ctx, new Function('ctx', `with (ctx) {
    ${readSource('js/prisoner-rules.js')}
    ${readSource('js/models.js')}
    ${readSource('js/movement-rules.js')}
    return { validatePrisonerPlans, getPlannedPieceContents, isPrisoner, canMoveWholePiece, canMoveHeldUnit,
        getMergedPieceType, getUnitName, getSquarePieces, getBoardRows, getBoardSquare, isWaterBiome,
        forEachTerritorySquare, getPieceAt, getPieceByIdAt, getPiecesAt, arePlayersAllied,
        arePlayersFriendly, putPieceAt, removePieceAt, canUnitsEnterSquare,
        getAdjacentMoves, getUnitType, isMercenary, isRiverTransitioning,
        isRiverEmbarkation, isRiverDisembarkation, createUnit, isPrisonerOnly,
        releaseAlliancePrisoners, cancelReleasedPrisonerPlans };
}`)(ctx));
Object.assign(ctx, new Function('ctx', `with (ctx) {
    ${readSource('js/path-planning.js')}
    return { refreshMovementPaths, finalizeMovementPaths, sanitizeMovementPaths };
}`)(ctx));
Object.assign(ctx, new Function('ctx', `with (ctx) {
    ${readSource('js/constants.js')}
    ${readSource('js/map-geometry.js')}
    ${readSource('js/board-utils.js')}
    ${readSource('js/resource-purchases.js')}
    ${readSource('js/mercenaries.js')}
    ${readSource('js/objective-rules.js')}
    ${readSource('js/mission-rules.js')}
    ${readSource('js/battle-rules.js')}
    function getUnitType(unit) { return unit.type; }
    return { PLAYERS, PLAYER_COLORS, PLAYER_COLOR_NAMES, applyPlayerColors, randomizePlayerColors, choosePlayerColor,
        RESOURCE_PURCHASE_COSTS, PAWN_PURCHASE_OPTIONS, LUCKY_CARD_CATEGORIES, getResourcePurchaseCost, getResourceSpending, getResourceHolderForPlayer, getUnitResourceStore, refreshResourceTotals,
        purchaseResourceAction, useLuckyCard, cancelImmobilizedPlans, getBattleLuckyCardOptions,
        advanceMercenaryAuction, startMercenaryPurchase, applyMercenaryAuctionAction, placeMercenary,
        getMercenaryTargets, reconcileMercenaryPlacements, rebuildMercenaryPlanLocks,
        MERCENARY_COMPANIES, canStartMercenaryPurchase, canEmployMercenary, getMissionLabel };
}`)(ctx));

async function run() {
    document.getElementById('mp-province-distribution').value = 'legacy';
    document.getElementById('mp-province-size-variety').value = 'same';
    const privateReceived = [];
    const interceptedMessages = [];
    ctx.PrivateChat = {
        reset() {},
        receive(index, body) { privateReceived.push({ index, body }); },
        receiveIntercept(from, to, body) { interceptedMessages.push({ from, to, body }); }
    };
    let multiplayer = new Function('ctx', `with (ctx) { ${source}\n return Multiplayer; }`)(ctx);
    ctx.Multiplayer = multiplayer;
    document.getElementById('mp-name').value = 'Host';
    document.getElementById('mp-resource-mode').value = '12';
    document.getElementById('mp-resource-balance').value = 'require-all';
    document.getElementById('mp-resource-capitals').checked = true;
    document.getElementById('mp-resource-production-interval').value = '2';
    document.getElementById('mp-fog-sight').value = 'large';
    document.getElementById('mp-starting-army').value = 'full';
    document.getElementById('mp-starting-province-count').value = '1';
    document.getElementById('mp-auto-battles').checked = true;
    document.getElementById('mp-victory-points').value = '31';
    document.getElementById('mp-defeat-points').value = '-13';
    document.getElementById('mp-defeat-points').isDefeat = true;
    document.getElementById('btn-mp-create').handlers.click();
    await Promise.resolve();

    let guest = new FakeConnection('guest-id');
    relay.handlers.connection(guest);
    guest.emit('data', { type: 'join', name: 'Guest' });
    const initialColors = ctx.PLAYERS.map(player => player.color);
    assert(new Set(initialColors).size === 16 && initialColors.every(color => ctx.PLAYER_COLORS.includes(color)),
        'A new room assigns all sixteen unique palette colors');
    let colorPicker = document.getElementById('mp-roster').children.slice(-16)[0].children.at(-1);
    assert(colorPicker.children.length === 16 &&
        colorPicker.children[ctx.PLAYER_COLORS.indexOf(initialColors[1])].disabled,
        'The host sees all colors but cannot choose the guest color');
    assert(document.getElementById('mp-roster').children.slice(-16)[1].children.length === 2,
        'The host cannot edit another human color');
    guest.emit('data', { type: 'color', color: initialColors[0], index: 0 });
    assert(ctx.PLAYERS[0].color === initialColors[0] && ctx.PLAYERS[1].color === initialColors[1] &&
        guest.sent.at(-1).type === 'notice',
        'The host rejects another human color and ignores a forged player index');
    guest.emit('data', { type: 'color', color: 'gray' });
    assert(guest.sent.at(-1).type === 'notice' && ctx.PLAYERS[1].color === initialColors[1],
        'Rebel gray is not a selectable player color');
    guest.emit('data', { type: 'color', color: initialColors[2] });
    assert(ctx.PLAYERS[1].color === initialColors[2] &&
        guest.sent.at(-1).colors[1] === initialColors[2],
        'Guest color choices are applied by the host and synchronized');
    colorPicker = document.getElementById('mp-roster').children.slice(-16)[0].children.at(-1);
    colorPicker.children[ctx.PLAYER_COLORS.indexOf(initialColors[3])].handlers.click();
    assert(ctx.PLAYERS[0].color === initialColors[3] &&
        guest.sent.at(-1).colors[0] === initialColors[3],
        'The host color picker broadcasts its changes');
    const setupMode = document.getElementById('mp-setup-mode');
    const countSelect = document.getElementById('mp-count');
    const provinceSelect = document.getElementById('mp-starting-province-count');
    setupMode.value = 'agreement';
    setupMode.handlers.change();
    const distribution = document.getElementById('mp-province-distribution');
    const variety = document.getElementById('mp-province-size-variety');
    distribution.value = 'realistic';
    distribution.handlers.change();
    assert(!variety.disabled &&
        document.getElementById('mp-province-size-range').innerText.includes('9 cells'),
        'Realistic enables variety and displays the scaled default board size');
    variety.value = 'large';
    variety.handlers.change();
    assert(document.getElementById('mp-province-size-range').innerText.includes('5-12'),
        'Large variety scales limits to 144 cells');
    distribution.value = 'legacy';
    distribution.handlers.change();
    assert(variety.disabled, 'Legacy disables size variety');
    variety.value = 'same';
    countSelect.handlers.change({ target: { value: '16' } });
    assert(countSelect.value === '16', 'A lobby can select all sixteen players');
    let lobbyRows = document.getElementById('mp-roster').children.slice(-16);
    lobbyRows[15].children[2].handlers.click();
    provinceSelect.value = '2';
    provinceSelect.handlers.change();
    assert(provinceSelect.value === '1' && countSelect.value === '16',
        'A limit change must not remove an occupied high-numbered slot');
    lobbyRows = document.getElementById('mp-roster').children.slice(-16);
    lobbyRows[15].children[2].handlers.click();
    provinceSelect.value = '2';
    provinceSelect.handlers.change();
    assert(countSelect.value === '8', 'An unoccupied lobby contracts to the new limit');
    setupMode.value = 'custom';
    setupMode.handlers.change();
    countSelect.handlers.change({ target: { value: '16' } });
    assert(countSelect.value === '16', 'Custom placement permits sixteen players');
    ctx.applyPlayerColors([ctx.PLAYER_COLORS[2], ctx.PLAYER_COLORS[1],
        ctx.PLAYER_COLORS[0], ...ctx.PLAYER_COLORS.slice(3)]);
    for (let index = 2; index < 15; index++) {
        lobbyRows = document.getElementById('mp-roster').children.slice(-16);
        lobbyRows[index].children[2].handlers.click();
    }
    const lastGuest = new FakeConnection('last-guest');
    relay.handlers.connection(lastGuest);
    lastGuest.emit('data', { type: 'join', name: 'Last Guest' });
    const lastSync = lastGuest.sent.find(message => message.type === 'sync');
    assert(lastSync && lastSync.you === 15 && lastSync.roster.length === 16,
        'The sixteenth player joins and receives a full roster snapshot');
    const humanColors = [ctx.PLAYERS[0].color, ctx.PLAYERS[1].color, ctx.PLAYERS[15].color];
    const displacedBotColor = ctx.PLAYERS[2].color;
    guest.emit('data', { type: 'color', color: displacedBotColor });
    assert(ctx.PLAYERS[1].color === displacedBotColor && ctx.PLAYERS[2].color !== displacedBotColor &&
        ctx.PLAYERS[0].color === humanColors[0] && ctx.PLAYERS[15].color === humanColors[2] &&
        new Set(ctx.PLAYERS.map(player => player.color)).size === 16 &&
        lastGuest.sent.at(-1).colors[1] === displacedBotColor,
        'Taking a bot color in a full lobby reassigns bots and synchronizes every human');
    const renamedRoster = lastGuest.sent.at(-1).roster;
    for (let index = 2; index < 15; index++) {
        const expectedName = `${ctx.PLAYERS[index].colorName} Bot`;
        assert(renamedRoster[index].name === expectedName && ctx.PLAYERS[index].name === expectedName,
            'Every bot name follows its reassigned color in host state and guest snapshots');
        lobbyRows = document.getElementById('mp-roster').children.slice(-16);
        assert(lobbyRows[index].children[1].innerText === `${expectedName} (bot)`,
            'The host lobby shows updated bot names');
    }
    assert(ctx.PLAYERS[1].colorName === 'Red' && renamedRoster[2].name !== 'Red Bot' &&
        renamedRoster[0].name === 'Host' && renamedRoster[1].name === 'Guest' &&
        renamedRoster[15].name === 'Last Guest',
        'Taking Red removes the misleading Red Bot name and preserves human names');
    assert(ctx.getMissionLabel({ kind: 'no-attack-player', targetPlayer: 3 }) ===
        `Do not attack ${ctx.PLAYERS[2].colorName} Bot for 12 rounds`,
        'A restraint mission names the actual opponent, not the recipient newly assigned Red');
    lastGuest.close();
    for (let index = 2; index < 15; index++) {
        lobbyRows = document.getElementById('mp-roster').children.slice(-16);
        lobbyRows[index].children[2].handlers.click();
    }
    countSelect.handlers.change({ target: { value: '2' } });
    provinceSelect.value = '1';
    setupMode.value = 'agreement';
    setupMode.handlers.change();
    ctx.PLAYERS.splice(4);
    multiplayer = new Function('ctx', `with (ctx) { ${source}\n return Multiplayer; }`)(ctx);
    ctx.Multiplayer = multiplayer;
    document.getElementById('btn-mp-create').handlers.click();
    await Promise.resolve();
    guest = new FakeConnection('guest-id');
    relay.handlers.connection(guest);
    guest.emit('data', { type: 'join', name: 'Guest' });
    document.getElementById('mp-victory-points').value = '0';
    document.getElementById('btn-mp-start').handlers.click();
    assert(starts === 0 && !state.multiplayer, 'Invalid victory threshold prevents starting');
    document.getElementById('mp-victory-points').value = '31';
    document.getElementById('mp-defeat-points').value = '0';
    document.getElementById('btn-mp-start').handlers.click();
    assert(starts === 0 && !state.multiplayer, 'Invalid defeat threshold prevents starting');
    document.getElementById('mp-defeat-points').value = '-13';
    setupMode.value = 'custom';
    setupMode.handlers.change();
    assert(!document.getElementById('mp-custom-options').classList.contains('hidden'),
        'Custom placement controls must be visible');
    document.getElementById('btn-mp-start').handlers.click();
    assert(multiplayer.isEditingSetup() && starts === 0 && !state.multiplayer,
        'Starting without custom placement must open the editor, not start a match');
    guest.emit('data', { type: 'color', color: ctx.PLAYERS[2].color });
    assert(customColorRefreshes === 1 && multiplayer.isEditingSetup(),
        'Guest color changes refresh host setup controls without leaving the editor');
    multiplayer.confirmSetup();
    assert(!multiplayer.isEditingSetup(), 'Empty sandbox placements are allowed');
    document.getElementById('btn-mp-setup').handlers.click();
    assert(multiplayer.setupMatchesRoom([true, true, false, false]) &&
        !multiplayer.setupMatchesRoom([true, false, true, false]) &&
        !multiplayer.setupMatchesRoom([true, true, true, false]),
        'Saved setups must match the room colors, not just the count');
    const custom = state.customSetupBoard;
    custom[0][0] = { id: 'guest-piece', player: 2, type: 'p',
        contents: [{ id: 'unit', player: 2, type: 'p', experience: 2, armour: 1 }] };
    for (const player of [1, 2]) {
        ['k', 'q', 'r'].forEach((type, column) => {
            custom[player * 4][column] = { id: `p${player}-${type}`, player, type,
                contents: [{ id: `p${player}-${type}-unit`, player, type }] };
        });
    }
    const saved = [{ activePlayers: [true, true, true, false], board: custom }];
    ctx.getSavedSetups = () => saved;
    ctx.playerSelectionError = element();
    const loadSavedSetup = new Function('ctx', `with (ctx) {
        ${readSource('js/setup-actions.js')}
        return loadSavedSetup;
    }`)(ctx);
    // A valid three-player setup is incompatible with a two-player room.
    const third = JSON.parse(JSON.stringify(custom));
    ['k', 'q', 'r'].forEach((type, column) => {
        third[12][column] = { player: 3, type, contents: [{ player: 3, type }] };
    });
    saved[0].board = third;
    loadSavedSetup(0);
    assert(state.customSetupBoard === custom && ctx.customSetupStatusEl.innerText.includes('same players'),
        'Loading an incompatible saved setup must leave the draft intact');
    saved[0] = { activePlayers: [true, true, false, false], board: custom };
    loadSavedSetup(0);
    assert(state.customSetupBoard !== custom && state.customSetupBoard[0][0].id === 'guest-piece',
        'Compatible saved setups must load as independent drafts');
    const draft = state.customSetupBoard;
    draft[4][0].contents.push({ player: 1, type: 'k' });
    multiplayer.confirmSetup();
    assert(!multiplayer.isEditingSetup(), 'Duplicate Kings are allowed in sandbox placements');
    document.getElementById('btn-mp-setup').handlers.click();
    state.customSetupBoard[4][0].contents.pop();
    state.customSetupBoard[4][1].contents.push({ id: 'stack-pawn', player: 1, type: 'p' });
    state.customSetupBoard[4][3] = { player: 1, type: 'r', contents: [{ player: 1, type: 'r' }] };
    multiplayer.confirmSetup();
    assert(!multiplayer.isEditingSetup(), 'Adjacent towers are allowed in sandbox placements');
    document.getElementById('btn-mp-setup').handlers.click();
    state.customSetupBoard[4][3] = null;
    const paintedMap = {
        biomes: Array.from({ length: 16 }, () => Array(16).fill('plains')),
        provinceResources: Array.from({ length: 16 }, () => [])
    };
    paintedMap.biomes[2][2] = 'mountain';
    paintedMap.provinceResources[0] = [
        { type: 'gold', productionChance: 75, row: 1, column: 1 },
        { type: 'wood', productionChance: 12.5, row: 1, column: 1 }
    ];
    ctx.customMapPreview = { seed: 'painted-map', starting: paintedMap };
    multiplayer.confirmSetup();
    assert(!multiplayer.isEditingSetup() && starts === 0,
        'Confirming placement must return to the lobby without starting');
    document.getElementById('btn-mp-setup').handlers.click();
    state.customSetupBoard[0][0] = null;
    ctx.customMapPreview.starting.biomes[2][2] = 'forest';
    ctx.customMapPreview.starting.provinceResources[0][0].productionChance = 0;
    document.getElementById('btn-custom-setup-back').handlers.click();
    document.getElementById('btn-mp-generate-map').handlers.click();
    assert(!multiplayer.isEditingSetup(), 'Back to lobby must exit the editor');
    document.getElementById('mp-resource-balance').value = 'allow-empty';
    document.getElementById('mp-resource-balance').handlers.change();
    assert(document.getElementById('mp-map-preview-status').innerText.includes('Settings changed'),
        'Changing balance invalidates the lobby preview');
    document.getElementById('mp-resource-balance').value = 'require-all';
    document.getElementById('mp-resource-balance').handlers.change();
    defaultProgression.checked = false;
    document.getElementById('btn-mp-generate-map').handlers.click();
    assert(defaultProgression.checked &&
        document.getElementById('mp-status').innerText.includes('reset to the default') &&
        document.getElementById('mp-map-preview-status').innerText.includes('Preview ready'),
        'An absent progression selection restores the documented default and generates the preview');
    document.getElementById('btn-mp-random-seed').handlers.click();
    assert(document.getElementById('mp-map-seed').value === 'test-seed', 'Random seed fills the lobby seed field');
    assert(document.getElementById('btn-mp-start').disabled, 'Random seed invalidates the lobby preview');
    assert(document.getElementById('mp-map-preview-status').innerText.includes('Settings changed'),
        'Random seed prompts for a new preview');
    document.getElementById('btn-mp-generate-map').handlers.click();
    const capitalOption = document.getElementById('mp-resource-capitals');
    capitalOption.checked = false;
    capitalOption.handlers.change();
    assert(document.getElementById('btn-mp-start').disabled,
        'Changing capital eligibility invalidates the lobby preview');
    document.getElementById('mp-resource-mode').value = '16';
    document.getElementById('mp-resource-mode').handlers.change();
    assert(capitalOption.checked && capitalOption.disabled, '16-resource mode forces capitals on');
    document.getElementById('mp-resource-mode').value = '12';
    document.getElementById('mp-resource-mode').handlers.change();
    assert(!capitalOption.disabled, 'Other modes allow changing capital eligibility');
    document.getElementById('mp-show-resources-to-others').checked = true;
    document.getElementById('btn-mp-generate-map').handlers.click();
    guest.close();
    document.getElementById('btn-mp-start').handlers.click();
    assert(starts === 0, 'A custom match must wait for connected players');
    guest.open = true;
    relay.handlers.connection(guest);
    guest.emit('data', { type: 'join', name: 'Guest' });
    failMatchStart = true;
    document.getElementById('btn-mp-start').handlers.click();
    assert(starts === 0 && !state.multiplayer &&
        document.getElementById('mp-status').innerText.includes('test initialization failure') &&
        !document.getElementById('mp-modal').classList.contains('hidden'),
        'A failed initialization must report the error and leave the host able to retry');
    failMatchStart = false;
    document.getElementById('btn-mp-start').handlers.click();
    assert(state.multiplayer && state.round === 1, 'Host should start a multiplayer game');
    assert(!document.getElementById('game-room-code').classList.contains('hidden') &&
        document.getElementById('game-room-code-value').innerText === document.getElementById('mp-room-code').innerText,
        'The host sees the lobby room code during the match');
    const previousBattle = state.pendingBattle;
    const progressId = 'unanimous-battle-start';
    ctx.activeBattleProgressId = progressId;
    state.pendingBattle = { id: progressId, started: false, group: { candidates: [] } };
    ctx.clashOverlay.classList.remove('hidden');
    ctx.btnStartBattle.classList.remove('hidden');
    ctx.btnProceedBattle.classList.add('hidden');
    let battleStarted = false;
    multiplayer.requestBattleProgress('start', progressId, () => {
        battleStarted = true;
        state.pendingBattle.started = true;
        ctx.btnStartBattle.classList.add('hidden');
    });
    assert(!battleStarted, 'The host waits for every active human to ready the battle');
    guest.emit('data', { type: 'battle-progress', stage: 'start', progressId, gameId: 1, round: 1 });
    assert(battleStarted, 'The battle starts as soon as all active human players are ready');
    ctx.btnProceedBattle.classList.remove('hidden');
    let battleProceeded = false;
    multiplayer.requestBattleProgress('proceed', progressId, () => {
        battleProceeded = true;
        ctx.clashOverlay.classList.add('hidden');
    });
    assert(!battleProceeded, 'The host also waits for every active human before proceeding');
    guest.emit('data', { type: 'battle-progress', stage: 'proceed', progressId, gameId: 1, round: 1 });
    assert(battleProceeded, 'All active human players can proceed without the countdown');
    state.pendingBattle = previousBattle;
    ctx.activeBattleProgressId = null;
    ctx.clashOverlay.classList.add('hidden');
    const startedColors = ctx.PLAYERS.map(player => player.color);
    guest.emit('data', { type: 'color', color: startedColors[2] });
    assert(ctx.PLAYERS.every((player, index) => player.color === startedColors[index]) &&
        guest.sent.at(-1).type === 'notice',
        'Colors are locked once the match starts');
    assert(multiplayer.getPrivateChatState().roster[0].userId === 'host-id' &&
        multiplayer.getPrivateChatState().roster[1].userId === 'guest-id',
        'The roster exposes authenticated identities for private delivery');
    await multiplayer.sendPrivateMessage(1, 'hello');
    assert(relay.privateSent.p_recipient === 'guest-id' && relay.privateSent.p_game === 1 &&
        relay.privateSent.p_connection_id === null, 'Host private messages address only the selected guest');
    relay.handlers.privateMessage({ sender_id: 'guest-id', game_id: 1, body: 'secret' });
    relay.handlers.privateMessage({ sender_id: 'stranger', game_id: 1, body: 'ignore' });
    relay.handlers.privateMessage({ sender_id: 'guest-id', game_id: 2, body: 'future' });
    assert(privateReceived.length === 1 && privateReceived[0].index === 1 &&
        privateReceived[0].body === 'secret', 'Private messages require a known sender and current game');
    assert(relay.handlers.privateMessage({ sender_id: 'guest-id', game_id: 2, body: 'future' }) === false,
        'Future-game messages wait for the corresponding snapshot');
    multiplayer.getPrivateChatState().roster[2] = { userId: 'third-id', connected: true };
    relay.handlers.privateMessage({ sender_id: 'guest-id', original_recipient_id: 'third-id',
        game_id: 1, body: 'intercepted' });
    relay.handlers.privateMessage({ sender_id: 'guest-id', original_recipient_id: 'host-id',
        game_id: 1, body: 'not an intercepted copy' });
    assert(interceptedMessages.length === 1 && interceptedMessages[0].from === 1 &&
        interceptedMessages[0].to === 2 && interceptedMessages[0].body === 'intercepted',
        'Intercepted copies are routed separately and identify both participants');
    multiplayer.getPrivateChatState().roster[2] = null;
    assert(starts === 1 && state.board[0][0].id === 'guest-piece' &&
        state.board[0][0].contents[0].experience === 2,
        'Starting must use the confirmed custom board, not discarded edits');
    assert(state.biomes[2][2] === 'mountain' &&
        state.provinceResources[0][0].productionChance === 75 &&
        state.provinceResources[0][1].productionChance === 12.5,
        'Starting must preserve the confirmed edited map and independent resource sites, not discarded edits');
    state.biomes = Array.from({ length: 16 }, () => Array(16).fill('plains'));
    state.biomes[0][1] = 'mountain';
    state.hillHeld = [[{ player: 1, ids: ['held-unit'] }]];
    multiplayer.onBoardRendered();
    guest.emit('data', { type: 'commit', gameId: 1, round: 1,
        plan: [{ from: [0, 0], to: [0, 1], pieceId: 'guest-piece' }] });
    assert(!state.committed[1], 'The host must reject plans that enter mountains');
    state.biomes[0][1] = 'plains';
    state.horde[1] = true;
    state.missionBatches = [{ missions: [{ secret: 'Host mission' }],
        completedMissions: [{ secret: 'Host completed mission' }] },
        { missions: [{ secret: 'Guest mission' }],
            completedMissions: [{ secret: 'Guest completed mission' }] }, null, null];
    state.missionPoints = [7, 2, 0, 0];
    state.executionCounts = [3, 2, 0, 0];
    const savedObjectives = state.objectives;
    state.objectives = [
        savedObjectives[0],
        [{ ...savedObjectives[1][0], kind: 'defendor', points: 4, completed: false, castleLost: true }], [], []
    ];
    guest.emit('data', { type: 'join', name: 'Guest' });
    const sync = guest.sent.filter(message => message.type === 'sync' && message.game).pop();
    assert(sync.game.provinceDistribution === 'legacy' && sync.game.provinceSizeVariety === 'same',
        'Game snapshots retain province generation settings for guests and reconnects');
    assert(state.victoryPoints === 31 && state.defeatPoints === -13 &&
        sync.game.victoryPoints === 31 && sync.game.defeatPoints === -13,
        'Host thresholds are applied and included in guest snapshots');
    assert(state.autoBattles && sync.game.autoBattles,
        'The host-selected automatic battle mode is included in reconnect snapshots');
    document.getElementById('battle-countdown').innerText = 'Battle starts in 4s';
    guest.emit('data', { type: 'join', name: 'Guest' });
    assert(guest.sent.filter(message => message.type === 'battle').at(-1).countdown === 'Battle starts in 4s',
        'Reconnecting guests receive the current battle countdown');
    document.getElementById('battle-countdown').innerText = '';
    assert(sync.game.objectives[0].length === 0 && sync.game.objectives[1][0].castleLost,
        'Reconnect snapshots keep Defendor failure private and permanent for its owner');
    assert(sync.game.executionCounts[0] === 3 && sync.game.executionCounts[1] === 2,
        'Reconnect snapshots synchronize each player’s execution count');
    state.objectives = savedObjectives;
    state.objectiveIntel = [
        [{ type: 'expose-ambition', target: 2, round: 1, objectives: [{ label: 'Host report', points: 3, status: 'in progress' }] }],
        [{ type: 'expose-ambition', target: 1, round: 1, objectives: [{ label: 'Guest report', points: 4, status: 'completed' }] }],
        [], []
    ];
    state.planningIntel = [[], [{ target: 1, round: 1 }], [], []];
    state.plans[0] = [{ pieceId: 'host-plan', from: [1, 1], to: [2, 2] }];
    guest.emit('data', { type: 'join', name: 'Guest' });
    const intelSync = guest.sent.filter(message => message.type === 'sync' && message.game).pop();
    assert(intelSync.game.objectiveIntel[0].length === 0 &&
        intelSync.game.objectiveIntel[1][0].objectives[0].label === 'Guest report',
        'Reconnect snapshots send only the recipient private objective reports');
    assert(intelSync.intelPlans[0].target === 1 &&
        intelSync.intelPlans[0].plan[0].from[0] === 1 &&
        !Object.hasOwn(intelSync.game, 'plans'),
        'Reconnect snapshots privately send only the Spyglass target’s arrows');
    state.planningIntel = [[], [], [], []];
    state.plans[0] = [];
    sync.game.capitalTowerIds = [...sync.game.capitalTowerIds];
    sync.game.horde = [...sync.game.horde];
    assert(sync.game.board[0][0].id === 'guest-piece' &&
        sync.game.board[4][1].contents.length === 2,
        'Guests must receive the authoritative custom starting board and stacks');
    assert(sync.game.biomes === state.biomes && sync.game.hillHeld === state.hillHeld,
        'Guest snapshots must include the authoritative terrain and hill history');
    assert(sync.game.capitalTowerIds[0] === null && sync.game.horde[1],
        'Guest snapshots must synchronize capital and horde status');
    assert(state.resourceMode === '12' && sync.game.resourceMode === '12',
        'The host-selected resource mode must be used and synchronized');
    assert(state.resourceBalance === 'require-all' && sync.game.resourceBalance === 'require-all',
        'The host-selected balance must be used and synchronized');
    assert(state.resourceCapitals === true && sync.game.resourceCapitals === true,
        'Capital eligibility must be used and synchronized');
    assert(state.resourceProductionInterval === 2 && sync.game.resourceProductionInterval === 2,
        'The host-selected production interval must be used and synchronized');
    assert(state.showResourcesToOthers && sync.game.showResourcesToOthers &&
        sync.game.resources[0].gold === 99 && sync.game.resources[1].gold === 3,
        'The default visible setting shares all resource balances with multiplayer guests');
    assert(state.fogSight === 'large' && sync.game.fogSight === 'large',
        'The host-selected fog sight must be used and synchronized to guests');
    assert(sync.game.provinceResources === state.provinceResources &&
        sync.game.lastResourceProductionRound === state.lastResourceProductionRound &&
        sync.game.provinceResources[0][0].productionChance === 75 &&
        sync.game.provinceResources[0][1].productionChance === 12.5 &&
        sync.game.provinceResources[0][0].row === 1 &&
        sync.game.provinceResources[0][0].column === 1,
        'Rejoining guests must receive resource locations, chances and the last production round');
    assert(sync.game.provinceFood[0] === 4 && sync.game.provinceFoodOwners[0] === 2 &&
        sync.game.lastProvinceFoodRound === 4, 'Guest snapshots include province food state');
    guest.emit('data', { type: 'purchase', action: 'province-food', targetId: '16', gameId: 1, round: 1 });
    assert(!refillRequest, 'Out-of-range food refill targets are rejected');
    guest.emit('data', { type: 'purchase', action: 'province-food', targetId: '0', gameId: 1, round: 1 });
    assert(refillRequest.player === 2 && refillRequest.province === 0 && state.provinceFood[0] === 5,
        'The host applies a guest food refill to the authenticated player and province');
    assert(guest.sent.filter(message => message.type === 'sync' && message.game).pop().game.provinceFood[0] === 5,
        'A food refill is synchronized to guests');
    const savedResources = state.resources;
    state.round = 3;
    state.board[1][0] = { id: 'guest-upgrade-tower', player: 2, type: 'r', contents: [{
        id: 'guest-upgrade-tower-unit', player: 2, type: 'r',
        resourceStockpile: { stone: 2, wood: 2, food: 2, gold: 1 }
    }] };
    ctx.refreshResourceTotals();
    guest.emit('data', { type: 'purchase', action: 'resource', targetId: '16:0', gameId: 1, round: 3 });
    assert(!state.provinceResources[0][0].productionUpgraded, 'The host rejects invalid site targets');
    guest.emit('data', { type: 'purchase', action: 'resource', targetId: '0:0', gameId: 1, round: 3 });
    assert(state.provinceResources[0][0].productionUpgraded && state.resources[1].stone === 0 &&
        state.resources[1].wood === 0 && state.resources[1].food === 0 && state.resources[1].gold === 0,
        'The host applies and charges an authenticated guest site upgrade on a non-fourth round');
    assert(guest.sent.filter(message => message.type === 'sync' && message.game).pop()
        .game.provinceResources[0][0].productionUpgraded, 'Guest snapshots include the site upgrade');
    guest.emit('data', { type: 'purchase', action: 'resource', targetId: '0:0', gameId: 1, round: 3 });
    assert(guest.sent.some(message => message.type === 'notice' && message.text.includes('Purchase rejected')),
        'The host rejects a repeated upgrade');
    const guestTower = state.board[1][0].contents[0];
    guestTower.resourceStockpile = { gold: 1, food: 2 };
    ctx.refreshResourceTotals();
    const previousHand = state.luckyCards[1].slice();
    guest.emit('data', { type: 'purchase', action: 'lucky', targetId: '__proto__', gameId: 1, round: 3 });
    assert(state.luckyCards[1].length === previousHand.length && state.resources[1].gold === 1,
        'The host rejects an invalid Lucky Card category without charging');
    guest.emit('data', { type: 'purchase', action: 'lucky', targetId: 'intrigue', gameId: 1, round: 3 });
    const purchasedCard = state.luckyCards[1].at(-1);
    assert(state.luckyCards[1].length === previousHand.length + 1 &&
        ctx.LUCKY_CARD_CATEGORIES.intrigue.types.includes(purchasedCard.type) &&
        state.resources[1].gold === 0 && state.resources[1].food === 0,
        'The host draws from and charges the requested guest category');
    assert(guest.sent.filter(message => message.type === 'sync' && message.game).pop()
        .game.luckyCards[1].some(card => card.id === purchasedCard.id),
        'The purchased card is synchronized to the guest');
    state.luckyCards[1] = previousHand;
    state.round = 4;
    const savedPlans = state.plans;
    state.plans = [[{ from: [1, 1], to: [1, 2] }, { prisonerAction: 'release' }], [], [], []];
    state.luckyCards = [[{ id: 'host-secret-card', type: 'steal' }],
        [{ id: 'guest-stop-card', type: 'immobilize' }], [], []];
    state.forceMarch = [[{ pieceId: 'host-secret-march', used: false }],
        [{ pieceId: 'guest-march', used: false }], [], []];
    multiplayer.syncAlliedState();
    const cardsSync = guest.sent.filter(message => message.type === 'sync' && message.game).pop();
    assert(cardsSync.game.luckyCards[0].length === 0 &&
        cardsSync.game.luckyCards[1][0].id === 'guest-stop-card' &&
        !JSON.stringify(cardsSync).includes('host-secret-card') &&
        cardsSync.game.forceMarch[0].length === 0 &&
        cardsSync.game.forceMarch[1][0].pieceId === 'guest-march' &&
        !JSON.stringify(cardsSync).includes('host-secret-march'),
        'Snapshots disclose only the recipient hand and Force March permissions');
    multiplayer.broadcastResolutionStart([{
        player: 1, pieceId: 'moving-piece', from: [1, 1], to: [1, 2],
        visibleTargetIds: ['private-visible-target']
    }]);
    const animation = guest.sent.filter(message => message.type === 'anim').pop();
    assert(animation && !JSON.stringify(animation).includes('private-visible-target'),
        'Per-player target visibility is not disclosed in animation broadcasts');
    const cardMessage = { type: 'lucky-card', gameId: 1, round: 4, cardId: 'guest-stop-card', target: 1 };
    guest.emit('data', { ...cardMessage, gameId: 99 });
    guest.emit('data', { ...cardMessage, round: 99 });
    guest.emit('data', { ...cardMessage, target: '1' });
    guest.emit('data', { ...cardMessage, cardId: 'host-secret-card', target: 'gold' });
    assert(state.luckyCards[1].length === 1 && state.immobilizedUntilRound[0] === 0,
        'Stale, malformed, and other-player card requests do not consume cards or apply effects');
    state.committed[1] = true;
    guest.emit('data', cardMessage);
    assert(state.luckyCards[1].length === 1, 'Committed card use is rejected');
    state.committed[1] = false;
    guest.emit('data', cardMessage);
    assert(state.luckyCards[1].length === 0 && state.immobilizedUntilRound[0] === 5 &&
        state.plans[0].length === 1 && state.plans[0][0].prisonerAction,
        'Authenticated guest card use consumes the card and cancels target movement');
    const usedCardSync = guest.sent.filter(message => message.type === 'sync' && message.game).pop();
    assert(usedCardSync.game.immobilizedUntilRound[0] === 5 &&
        usedCardSync.game.luckyCards[1].length === 0, 'Card use and public effects synchronize');
    guest.emit('data', cardMessage);
    assert(state.immobilizedUntilRound[0] === 5, 'Replayed requests cannot reuse cards');
    const priorReports = state.objectiveIntel[1].length;
    state.luckyCards[1].push({ id: 'guest-expose', type: 'expose-ambition' });
    const exposeMessage = { type: 'lucky-card', gameId: 1, round: 4, cardId: 'guest-expose', target: 1 };
    guest.emit('data', { ...exposeMessage, round: 3 });
    assert(state.objectiveIntel[1].length === priorReports, 'Stale reveal requests create no reports');
    guest.emit('data', exposeMessage);
    const revealedSync = guest.sent.filter(message => message.type === 'sync' && message.game).pop();
    assert(state.luckyCards[1].length === 0 &&
        state.objectiveIntel[1].at(-1).objectives[0].label === 'Host secret' &&
        revealedSync.game.objectiveIntel[1].length === priorReports + 1 &&
        revealedSync.game.objectives[0].length === 0 &&
        !JSON.stringify(revealedSync).includes('Host report'),
        'The host resolves guest reveals and synchronizes only their reports, not the target objective list or other reports');
    guest.emit('data', exposeMessage);
    assert(state.objectiveIntel[1].length === priorReports + 1, 'Replayed reveals cannot create another report');
    const originalHostBatch = state.missionBatches[0];
    state.missionBatches[0] = {
        missions: [{ kind: 'avoid-kill', targetUnit: { name: 'Host Queen' }, points: 2, status: 'active' }]
    };
    state.luckyCards[1].push({ id: 'guest-mission-intel', type: 'steal-mission-plans' });
    guest.emit('data', { type: 'lucky-card', gameId: 1, round: 4, cardId: 'guest-mission-intel', target: 1 });
    const missionIntelSync = guest.sent.filter(message => message.type === 'sync' && message.game).pop();
    assert(state.luckyCards[1].length === 0 &&
        missionIntelSync.game.objectiveIntel[1].at(-1).objectives[0].label === 'Keep your Host Queen alive' &&
        missionIntelSync.game.missionBatches[0] === null,
        'Guest mission reveals save a private report without exposing the target mission batch');
    state.missionBatches[0] = originalHostBatch;
    state.phase = 'RESOLVING';
    const battleCardMessage = {
        type: 'battle-card', gameId: 1, round: 4, cardId: 'guest-ward', battleId: 'battle-valid',
        player: 1
    };
    guest.emit('data', { ...battleCardMessage, gameId: 99 });
    guest.emit('data', battleCardMessage);
    assert(battleCardRequest.player === 2 && battleCardRequest.cardId === 'guest-ward' &&
        battleCardRequest.battleId === 'battle-valid',
        'The host derives the battle-card owner from the authenticated connection');
    const savedBattleCardUse = ctx.useBattleLuckyCard;
    ctx.useBattleLuckyCard = () => 'Battle card rejected';
    const messagesBeforeRejection = guest.sent.length;
    guest.emit('data', battleCardMessage);
    const rejectionMessages = guest.sent.slice(messagesBeforeRejection);
    assert(rejectionMessages.some(message => message.type === 'notice' && message.text === 'Battle card rejected') &&
        rejectionMessages.some(message => message.type === 'sync') &&
        rejectionMessages.some(message => message.type === 'battle'),
        'Rejected guest card requests restore both hand and battle controls');
    ctx.useBattleLuckyCard = savedBattleCardUse;
    state.phase = 'PLANNING';
    const guestUpgradeUnit = { id: 'guest-blacksmith-armour', player: 2, type: 'p', name: 'Guest Pawn', armour: 0 };
    state.board[1][0].contents.push(guestUpgradeUnit);
    state.luckyCards[1].push({ id: 'guest-blacksmith', type: 'blacksmith-gift' });
    const upgradeMessage = { type: 'lucky-card', gameId: 1, round: 4,
        cardId: 'guest-blacksmith', target: 'resource:0:0' };
    guest.emit('data', upgradeMessage);
    assert(state.luckyCards[1].length === 1 && guestUpgradeUnit.armour === 0,
        'The host rejects resource targets without consuming Blacksmith Gift');
    guest.emit('data', { ...upgradeMessage, target: 'armour:guest-blacksmith-armour' });
    assert(guestUpgradeUnit.armour === 1 && state.luckyCards[1].length === 0,
        'The host applies a guest Blacksmith Gift without resources');
    const upgradeSync = guest.sent.filter(message => message.type === 'sync' && message.game).pop();
    assert(upgradeSync.game.board[1][0].contents.some(unit =>
        unit.id === 'guest-blacksmith-armour' && unit.armour === 1),
        'The upgraded unit is included in guest snapshots');
    state.activePlayers[2] = true;
    state.luckyCards[1].push({ id: 'guest-intercept', type: 'intercept' });
    guest.emit('data', { type: 'lucky-card', gameId: 1, round: 4, cardId: 'guest-intercept', target: 1 });
    assert(interceptCall && interceptCall.p_interceptor === 'guest-id' &&
        interceptCall.p_target === 'host-id' && interceptCall.p_round === 4,
        'The host authorizes the correct private interception');
    assert(state.luckyCards[1].length === 0, 'A pending activation reserves its card');
    guest.emit('data', { type: 'lucky-card', gameId: 1, round: 4, cardId: 'guest-intercept', target: 1 });
    finishIntercept();
    await Promise.resolve();
    await Promise.resolve();
    assert(guest.sent.some(message => message.type === 'notice' && message.text.includes('through round 6')),
        'Only the owner receives activation confirmation');
    await multiplayer.advanceInterceptRound(5);
    assert(relay.interceptRound.p_round === 5 && relay.interceptRound.p_game === 1,
        'The host advances the private-message round before game progression');
    state.luckyCards[1].push({ id: 'guest-intercept-failure', type: 'intercept' });
    guest.emit('data', { type: 'lucky-card', gameId: 1, round: 4, cardId: 'guest-intercept-failure', target: 1 });
    failIntercept({ code: 'P0001', message: 'database rejected activation' });
    await Promise.resolve();
    await Promise.resolve();
    assert(state.luckyCards[1].some(card => card.id === 'guest-intercept-failure') &&
        guest.sent.some(message => message.type === 'notice' && message.text.includes('was not used')),
        'Definitive database failures restore the card and inform its owner');
    state.activePlayers[2] = false;
    state.plans = savedPlans;
    state.luckyCards = [[], [], [], []];
    state.immobilizedUntilRound = [0, 0, 0, 0];
    state.forceMarch = [[], [], [], []];
    delete state.provinceResources[0][0].productionUpgraded;
    state.board[1][0] = null;
    state.resources = savedResources;
    state.round = 1;
    document.getElementById('mp-show-resources-to-others').checked = false;
    state.showResourcesToOthers = false;
    multiplayer.syncAlliedState();
    const privateResourcesSync = guest.sent.filter(message => message.type === 'sync' && message.game).pop();
    assert(!privateResourcesSync.game.showResourcesToOthers &&
        privateResourcesSync.game.resources[1].gold === 3 &&
        privateResourcesSync.game.resources[0] === null &&
        privateResourcesSync.game.resources[2] === null &&
        privateResourcesSync.game.resources[3] === null,
        'The hidden setting keeps opponents’ resource balances out of multiplayer snapshots');
    assert(sync.game.objectives[1][0].label === 'Guest secret', 'Guest must receive its objectives');
    assert(sync.game.objectives[0].length === 0 &&
        !JSON.stringify(sync).includes('Host secret'), 'Snapshots must not leak another player objective');
    assert(sync.game.missionBatches[0] === null &&
        sync.game.missionBatches[1].missions[0].secret === 'Guest mission' &&
        sync.game.missionBatches[1].completedMissions[0].secret === 'Guest completed mission' &&
        sync.game.missionPoints[0] === null && sync.game.missionPoints[1] === 2 &&
        !JSON.stringify(sync).includes('Host mission') &&
        !JSON.stringify(sync).includes('Host completed mission'),
        'Snapshots must keep active and completed missions and their permanent points private');
    multiplayer.renameMyPlayer('Host Captain');
    assert(ctx.PLAYERS[0].name === 'Host Captain' &&
        guest.sent.filter(message => message.type === 'sync').pop().roster[0].name === 'Host Captain',
        'The host name must be propagated to the room');
    guest.emit('data', { type: 'rename', name: 'Guest Captain' });
    assert(ctx.PLAYERS[1].name === 'Guest Captain' &&
        guest.sent.filter(message => message.type === 'sync').pop().roster[1].name === 'Guest Captain',
        'A guest rename must be accepted for its own room slot and synchronized');
    guest.emit('data', { type: 'capture-choice', gameId: 1, round: 2,
        captureId: 'stale', unitId: 'unit', fate: 'execute' });
    assert(!captureRequest, 'Stale capture choices must be rejected');
    guest.emit('data', { type: 'capture-choice', gameId: 1, round: 1,
        player: 1, captureId: 'battle', unitId: 'unit', fate: 'keep' });
    assert(captureRequest.player === 2 && captureRequest.captureId === 'battle',
        'Capture authority must use the authenticated slot, not a submitted player');
    guest.emit('data', { type: 'allied-spoils', gameId: 99, round: 1, id: 'decision', action: 'choose', target: 1 });
    guest.emit('data', { type: 'allied-spoils', gameId: 1, round: 99, id: 'decision', action: 'choose', target: 1 });
    assert(!spoilsRequest, 'Stale game and round spoils decisions must not reach the authority');
    guest.emit('data', { type: 'allied-spoils', gameId: 1, round: 1,
        player: 1, id: 'decision', action: 'choose', target: 2 });
    assert(spoilsRequest.player === 2 && spoilsRequest.id === 'decision' && spoilsRequest.target === 2,
        'Spoils votes must use the authenticated player slot');
    guest.emit('data', { type: 'prisoner-action', gameId: 1, round: 1,
        player: 1, unitId: 'unit', action: 'release' });
    assert(!prisonerRequest, 'Immediate prisoner-action messages must no longer be accepted');

    guest.emit('data', { type: 'commit', gameId: 1, round: 2, plan: [] });
    assert(!state.committed[1], 'A stale or future turn must be ignored');
    const guestPlan = [{ from: [0, 0], to: [0, 1], pieceId: 'guest-piece' }];
    const guestPiece = state.board[0][0];
    const guestPath = {
        pieceId: guestPiece.id, unitIds: ['unit'], signature: 'unit:p:0', steps: [
            { from: [0, 0], to: [0, 1], kind: 'move', round: 1 },
            { from: [0, 1], to: [0, 2], kind: 'move', round: 3 }
        ]
    };
    const pathPlan = [{ ...guestPlan[0], pathId: guestPiece.id }];
    guest.emit('data', { type: 'draft', gameId: 1, round: 1, plan: pathPlan, paths: [guestPath] });
    assert(state.movementPaths[1].length === 1,
        'Guests must persist private routes without requiring a planning timer');
    state.tracingPathId = 'host-editing-route';
    guest.emit('data', { type: 'commit', gameId: 1, round: 1, plan: pathPlan, paths: [guestPath] });
    assert(state.committed[1] && state.movementPaths[1][0].steps.length === 2 &&
        state.tracingPathId === 'host-editing-route',
        'Committing a guest route must preserve its future steps and not interrupt host tracing');
    state.movementPaths[0] = [{ pieceId: 'host-private-route', steps: [] }];
    multiplayer.syncAlliedState();
    const routeSync = JSON.parse(JSON.stringify(guest.sent.filter(message => message.type === 'sync').pop()));
    assert(routeSync.myPaths[0].steps.length === 2 &&
        !JSON.stringify(routeSync).includes('host-private-route') && !routeSync.game.movementPaths,
        'Snapshots must send only the receiving player’s future routes');
    state.movementPaths[0] = [];
    state.tracingPathId = null;
    guest.emit('data', { type: 'unlock', gameId: 1, round: 1 });
    guest.emit('data', { type: 'draft', gameId: 1, round: 1, plan: [], paths: [] });
    assert(!state.movementPaths[1].length, 'Clearing a route must synchronize its deletion');
    guest.emit('data', { type: 'draft', gameId: 1, round: 1, plan: [], paths: [
        { ...guestPath, unitIds: ['host-unit'] }
    ] });
    assert(!state.movementPaths[1].length, 'The host must reject routes using another army’s units');
    const sharedHostArmy = { id: 'shared-host', player: 1, type: 'n',
        contents: [{ id: 'host-unit', player: 1, type: 'n' }] };
    state.board[0][0] = [sharedHostArmy, guestPiece];
    guest.emit('data', { type: 'commit', gameId: 1, round: 1, plan: guestPlan });
    assert(state.committed[1] && state.plans[1][0].contents[0].id === 'unit',
        'Guests can plan moves for a secondary army without using another owner’s units');
    guest.emit('data', { type: 'unlock', gameId: 1, round: 1 });
    guest.emit('data', { type: 'commit', gameId: 1, round: 1,
        plan: [{ ...guestPlan[0], pieceId: sharedHostArmy.id }] });
    assert(!state.committed[1], 'A shared square never grants control of another player’s army');
    state.pendingSpoils = { id: 'shared-spoils', kind: 'castle', participants: [1, 2], choices: { 1: 2 } };
    multiplayer.syncAlliedState();
    const sharedSync = JSON.parse(JSON.stringify(guest.sent.filter(message => message.type === 'sync').pop()));
    assert(sharedSync.game.board[0][0].length === 2 && sharedSync.game.pendingSpoils.choices[1] === 2,
        'Snapshots retain every co-located army and pending agreement votes');
    state.pendingSpoils = null;
    state.board[0][0] = guestPiece;
    const prisoner = { id: 'guest-prisoner', player: 2, originalPlayer: 1, prisonerOf: 2, type: 'q' };
    guestPiece.contents.push(prisoner);
    guestPiece.contents[0].type = 'n';
    state.round = 2;
    const decision = {
        from: [0, 0], to: [0, 0], pieceId: 'guest-piece', unitId: 'guest-prisoner', prisonerAction: 'release'
    };
    const commitPlan = plan => guest.emit('data', { type: 'commit', gameId: 1, round: 2, plan });
    state.immobilizedUntilRound[1] = 3;
    commitPlan([decision, ...guestPlan]);
    assert(!state.committed[1], 'The host rejects immobilized movement even when the remaining units could move');
    commitPlan([decision]);
    assert(state.committed[1], 'Immobilized players can still submit prisoner decisions');
    guest.emit('data', { type: 'unlock', gameId: 1, round: 2 });
    state.immobilizedUntilRound[1] = 0;
    commitPlan(guestPlan);
    assert(!state.committed[1], 'Even-round movement with a prisoner must be rejected');
    commitPlan([{ ...decision, unitId: 'unit' }]);
    assert(!state.committed[1], 'Normal units cannot receive prisoner actions');
    commitPlan([{ ...decision, prisonerAction: 'invalid' }]);
    assert(!state.committed[1], 'Unknown prisoner fates must be rejected');
    commitPlan([{ ...decision, to: [0, 1] }]);
    assert(!state.committed[1], 'Prisoner actions must be stationary');
    commitPlan([decision, decision]);
    assert(!state.committed[1], 'Duplicate prisoner decisions must be rejected');
    commitPlan([decision, { ...guestPlan[0], isUnmerge: true,
        unitId: prisoner.id, sourcePieceId: 'guest-piece' }]);
    assert(!state.committed[1], 'Prisoners cannot both leave custody and transfer');
    const groupPlan = { ...guestPlan[0], isUnmerge: true, sourcePieceId: 'guest-piece',
        unitIds: ['unit', prisoner.id], contents: [{ id: 'forged' }], pieceType: 'r' };
    commitPlan([groupPlan]);
    assert(!state.committed[1], 'Grouped resting prisoners must be rejected');
    commitPlan([{ ...groupPlan, unitIds: ['unit', 'unit'] }]);
    assert(!state.committed[1], 'Duplicate members within a group must be rejected');
    commitPlan([{ ...groupPlan, unitIds: ['unit', 'missing'] }]);
    assert(!state.committed[1], 'Unknown group members must be rejected');
    commitPlan([decision, groupPlan]);
    assert(!state.committed[1], 'Grouped prisoners cannot also receive custody decisions');
    const secondFighter = { id: 'second-fighter', player: 2, type: 'b' };
    guestPiece.contents.push(secondFighter);
    const mobileGroup = { ...groupPlan, unitIds: ['unit', 'second-fighter'] };
    commitPlan([mobileGroup, { ...mobileGroup, unitIds: ['unit'], to: [1, 0] }]);
    assert(!state.committed[1], 'The same unit cannot appear in two groups');
    commitPlan([mobileGroup]);
    assert(state.committed[1] && state.plans[1].length === 1, 'Non-pawn groups can move on even rounds');
    assert(state.plans[1][0].contents.length === 2 && state.plans[1][0].pieceType === 'n' &&
        state.plans[1][0].contents[1] === secondFighter,
        'Host must reconstruct group members and display type from authoritative units');
    guest.emit('data', { type: 'unlock', gameId: 1, round: 2 });
    guestPiece.contents.pop();
    commitPlan([guestPlan[0], decision]);
    assert(state.committed[1] && state.plans[1].length === 2,
        'Movement and a prisoner decision must be accepted regardless of plan order');
    assert(state.board[0][0].contents.includes(prisoner) && state.board[0][0].contents.length === 2,
        'Committing a prisoner action must not apply it immediately');
    assert(state.plans[1][0].contents.length === 1,
        'Host must rebuild movement using the remaining stack');
    assert(state.plans[1][1].prisonerAction === 'release', 'Host must preserve the validated prisoner decision');
    guest.emit('data', { type: 'unlock', gameId: 1, round: 2 });
    assert(!state.committed[1], 'Unlocking allows prisoner decisions to be changed');
    guestPiece.contents.pop();
    guestPiece.contents[0].type = 'p';
    state.round = 2;
    state.plans[1] = [];
    state.committed[1] = false;
    state.forceMarch[1] = [{ pieceId: 'guest-piece', used: false }];
    const forceMarchPlan = [{
        pieceId: 'guest-piece', from: [0, 0], to: [0, 1], forceMarch: true
    }];
    commitPlan(forceMarchPlan);
    assert(state.committed[1] && state.plans[1][0].forceMarch &&
        state.forceMarch[1][0].used, 'The host must accept and spend an authorized Force March move');
    guest.emit('data', { type: 'unlock', gameId: 1, round: 2 });
    guest.emit('data', { type: 'draft', gameId: 1, round: 2, plan: [], paths: [] });
    commitPlan(forceMarchPlan);
    assert(!state.committed[1], 'A reset Force March move cannot be queued again in that round');
    state.round = 1;
    state.board[1][1] = { id: 'host-king', player: 1, type: 'k', contents: [{
        id: 'host-king-unit', player: 1, type: 'k', resourceStockpile: { gold: 99 }
    }] };
    state.board[1][2] = { id: 'guest-king', player: 2, type: 'k', contents: [{
        id: 'guest-king-unit', player: 2, type: 'k', resourceStockpile: { gold: 3 }
    }] };
    ctx.refreshResourceTotals();
    const tradeMessage = { type: 'resource-trade', gameId: 1, round: 1, target: 0,
        action: 'propose', actor: 0, terms: { give: { gold: 1 }, receive: { gold: 2 } } };
    guest.emit('data', { ...tradeMessage, gameId: 99 });
    guest.emit('data', { ...tradeMessage, round: 99 });
    assert(ctx.getPendingResourceTrades().length === 0, 'Stale match and round exchanges must be ignored');
    guest.emit('data', tradeMessage);
    const tradeId = state.resourceTrades[0].id;
    assert(state.resourceTrades[0].from === 1 && state.resourceTrades[0].to === 0,
        'Exchange senders must come from the authenticated slot, not payload actor');
    guest.emit('data', { ...tradeMessage, action: 'accept', id: tradeId });
    assert(state.resources[0].gold === 99 && state.resourceTrades.length === 1,
        'A guest cannot accept its own proposal');
    state.resourceTrades.push({ id: 500, from: 0, to: 2, give: { gold: 77 }, receive: { wood: 44 } });
    multiplayer.syncAlliedState();
    const tradeSync = JSON.parse(JSON.stringify(guest.sent.filter(message => message.type === 'sync').pop()));
    assert(tradeSync.game.resourceTrades[0].give.gold === 1 &&
        tradeSync.game.resourceTrades[0].receive.gold === 2, 'Participants receive complete exchange terms');
    assert(tradeSync.game.resourceTrades[1].give === undefined &&
        tradeSync.game.resourceTrades[1].receive === undefined, 'Other players never receive private exchange terms');
    state.resourceTrades.pop();
    assert(await multiplayer.requestResourceTrade(-1, 'propose', { give: { gold: 1 }, receive: {} }),
        'The host can broadcast independently of a direct exchange');
    const broadcastSync = JSON.parse(JSON.stringify(guest.sent.filter(message => message.type === 'sync').pop()));
    assert(broadcastSync.game.resourceTrades.some(trade => trade.to === -1 &&
        trade.from === 0 && trade.recipients.includes(1) && trade.give.gold === 1),
        'Broadcast terms and recipients reach the guest');
    guest.emit('data', { type: 'diplomacy', gameId: 99, round: 1, target: 0, action: 'request' });
    guest.emit('data', { type: 'diplomacy', gameId: 1, round: 99, target: 0, action: 'request' });
    assert(ctx.getPendingAllianceRequests().length === 0, 'Stale match and round diplomacy must be ignored');
    guest.emit('data', { type: 'diplomacy', gameId: 1, round: 1, target: 0, action: 'request', actor: 0 });
    assert(ctx.getDiplomacyPair(0, 1).requestedBy === 1,
        'The authenticated slot, not the payload actor, owns a diplomacy action');
    guest.emit('data', { type: 'diplomacy', gameId: 1, round: 1, target: 0, action: 'accept' });
    assert(ctx.getDiplomacyPair(0, 1).status === 'war', 'Guests cannot accept their own requests');
    guest.emit('data', { type: 'commit', gameId: 1, round: 1, plan: guestPlan });
    assert(state.committed[1] && resolutions === 0, 'Guest commitment must wait for host');
    const pending = multiplayer.toggleCommit();
    assert(multiplayer.isPendingCommit(), 'Input must be locked while saving');
    assert(savedTurn.p_locked && savedTurn.p_round === 1 && resolutions === 0,
        'Host commitment must be persisted before resolving');
    finishSave();
    await pending;
    assert(resolutions === 0 && state.phase === 'COMMITTED',
        'All committed plans must still wait for alliance responses');
    const diplomacySync = JSON.parse(JSON.stringify(guest.sent.filter(message => message.type === 'sync').pop()));
    assert(diplomacySync.game.diplomacy[0].requestedBy === 1 &&
        diplomacySync.game.diplomacy[0].changedRound === 1, 'Snapshots preserve requests and round locks');
    await multiplayer.requestDiplomacy(1, 'accept');
    assert(resolutions === 0, 'Answering an alliance still waits for the pending exchange');
    assert(await multiplayer.requestResourceTrade(1, 'accept', null, tradeId),
        'A committed host can accept an exchange');
    assert(resolutions === 1 && state.phase === 'RESOLVING', 'Both commitments must resolve once');
    assert(!state.resourceTrades.some(trade => trade.to === -1),
        'An unanswered broadcast does not block resolution and expires before it begins');
    assert(state.resources[0].gold === 98 && state.resources[1].gold === 4,
        'Accepted exchanges transfer both full amounts through host-owned unit storage');
    guest.emit('data', { ...tradeMessage, action: 'accept', id: tradeId });
    assert(state.resources[0].gold === 98, 'Replayed responses cannot transfer resources twice');
    assert(state.plans[1][0].contents[0].id === 'unit', 'Host must rebuild submitted unit contents');
    guest.emit('data', { type: 'commit', gameId: 1, round: 1, plan: guestPlan });
    assert(resolutions === 1, 'Repeated commitments must not restart resolution');
    state.round = 2;
    multiplayer.beginNextRound();
    await multiplayer.requestDiplomacy(1, 'war');
    assert(ctx.getDiplomacyPair(0, 1).status === 'war', 'Host war declarations apply immediately');
    guest.emit('data', { type: 'diplomacy', gameId: 1, round: 2, target: 0, action: 'request' });
    assert(ctx.getPendingAllianceRequests().length === 0, 'War cannot be reversed in the same round');
    state.round = 3;
    multiplayer.beginNextRound();
    await multiplayer.requestDiplomacy(1, 'request');
    assert(await multiplayer.requestResourceTrade(1, 'propose', { give: { gold: 1 }, receive: {} }),
        'Alliance requests and exchanges can be pending together');
    guest.emit('data', { type: 'commit', gameId: 1, round: 3, plan: [] });
    const secondCommit = multiplayer.toggleCommit();
    finishSave();
    await secondCommit;
    assert(resolutions === 1, 'Host requests also block resolution');
    guest.emit('data', { type: 'diplomacy', gameId: 1, round: 3, target: 0, action: 'accept' });
    assert(resolutions === 1, 'A remaining exchange also blocks guest-triggered resolution');
    guest.emit('data', { type: 'resource-trade', gameId: 1, round: 3, target: 0,
        action: 'accept', id: state.resourceTrades[0].id });
    assert(resolutions === 2 && ctx.getDiplomacyPair(0, 1).status === 'allied',
        'A committed guest can accept and start resolution');
    state.round = 4;
    multiplayer.beginNextRound();
    await multiplayer.requestDiplomacy(1, 'war');
    state.round = 5;
    multiplayer.beginNextRound();
    await multiplayer.requestDiplomacy(1, 'request');
    await multiplayer.requestResourceTrade(1, 'propose', { give: { gold: 1 }, receive: {} });
    guest.emit('data', { type: 'commit', gameId: 1, round: 5, plan: [] });
    const thirdCommit = multiplayer.toggleCommit();
    finishSave();
    await thirdCommit;
    guest.close();
    const phaseBeforeRefreshTest = state.phase;
    state.phase = 'COMMITTED';
    multiplayer.refreshControls();
    assert(!document.getElementById('card-p2').querySelector('.player-name').innerText.startsWith('●'),
        'Refreshing multiplayer controls must not restore a circle beside the player name');
    assert(ctx.btnFinishPlan.title === 'Unlock Plan' &&
        ctx.btnFinishPlan['aria-label'] === 'Unlock Plan' &&
        document.getElementById('commit-plan-icon').innerText === '↶',
        'Committed players see an accessible unlock icon');
    state.phase = phaseBeforeRefreshTest;
    multiplayer.refreshControls();
    assert(!document.getElementById('btn-force-skip').classList.contains('hidden'),
        'Skipping must remain available for a committed disconnected player with pending requests');
    document.getElementById('btn-force-skip').handlers.click();
    assert(resolutions === 3 && ctx.getPendingAllianceRequests().length === 0 &&
        ctx.getDiplomacyPair(0, 1).status === 'war' && state.resourceTrades.length === 0,
        'Skipping disconnected players declines their requests and unblocks resolution');
    guest.open = true;
    relay.handlers.connection(guest);
    guest.emit('data', { type: 'join', name: 'Guest' });
    state.phase = 'GAME_OVER';
    multiplayer.refreshControls();
    assert(ctx.btnFinishPlan.title === 'Commit Plans' &&
        ctx.btnFinishPlan['aria-label'] === 'Commit Plans' &&
        document.getElementById('commit-plan-icon').innerText === '✓',
        'The commit icon and accessible label reset outside the committed phase');
    multiplayer.onNewGameRequested();
    document.getElementById('mp-count').handlers.change({ target: { value: '3' } });
    assert(document.getElementById('mp-setup-status').innerText.includes('before starting'),
        'Changing player count must clear the confirmed placement');
    setupMode.value = 'random';
    setupMode.handlers.change();
    document.getElementById('mp-count').handlers.change({ target: { value: '2' } });
    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    assert(starts === 2 && state.board[4][0] === null,
        'Random mode must not reuse a previously confirmed custom board');
    assert(state.startingPosition === 'random', 'Random mode must reach board initialization');
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();
    setupMode.value = 'agreement';
    setupMode.handlers.change();
    assert(document.getElementById('btn-mp-start').disabled, 'Changing starting mode invalidates the preview');
    const startingArmy = document.getElementById('mp-starting-army');
    startingArmy.value = 'default';
    startingArmy.handlers.change();
    assert(document.getElementById('btn-mp-start').disabled,
        'Changing starting army invalidates the preview');
    startingArmy.value = 'full';
    const provinceCount = document.getElementById('mp-starting-province-count');
    provinceCount.value = '2';
    provinceCount.handlers.change();
    assert(document.getElementById('btn-mp-start').disabled,
        'Changing starting province count invalidates the preview');
    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    assert(starts === 3 && state.phase === 'STARTING_POSITION',
        'Agreement must not enter normal planning when the match starts');
    guest.emit('data', { type: 'starting-confirm', gameId: 3 });
    assert(!state.startingConfirmed[1], 'Guest cannot confirm before selecting');
    guest.emit('data', { type: 'starting-province', gameId: 2, province: 5 });
    assert(state.startingProvinces[1] === null, 'Stale match selections must be rejected');
    multiplayer.requestStartingProvince(5);
    guest.emit('data', { type: 'starting-province', gameId: 3, province: 5 });
    assert(state.startingProvinces[1] === null, 'A simultaneous duplicate claim must be rejected by the host');
    multiplayer.requestStartingProvince(null);
    guest.emit('data', { type: 'starting-province', gameId: 3, province: 5, player: 1 });
    assert(state.startingProvinces[1] === 5 && state.startingProvinces[0] === null,
        'Province authority must use the authenticated guest slot');
    guest.emit('data', { type: 'starting-province', gameId: 3, province: null });
    assert(state.startingProvinces[1] === null, 'Guests can deselect before confirmation');
    guest.emit('data', { type: 'starting-province', gameId: 3, province: 5 });
    guest.emit('data', { type: 'starting-confirm', gameId: 3 });
    assert(!state.startingConfirmed[1], 'Guests must choose the configured number of provinces');
    guest.emit('data', { type: 'starting-province', gameId: 3, province: 7 });
    multiplayer.requestStartingProvince(7);
    assert(state.startingProvinces[0] === null, 'Extra provinces are also exclusive claims');
    guest.emit('data', { type: 'starting-confirm', gameId: 3 });
    assert(state.startingConfirmed[1] && agreementsFinished === 0,
        'One confirmation must wait for the other players');
    guest.emit('data', { type: 'starting-province', gameId: 3, province: 6 });
    assert(state.startingProvinces[1] === 5, 'Confirmed guests cannot change provinces');
    guest.emit('data', { type: 'commit', gameId: 3, round: 1, plan: [] });
    assert(!state.committed[1], 'Normal planning is unavailable during province selection');
    guest.close();
    guest.open = true;
    relay.handlers.connection(guest);
    guest.emit('data', { type: 'join', name: 'Guest' });
    const agreementSync = JSON.parse(JSON.stringify(guest.sent.filter(message => message.type === 'sync').pop()));
    assert(agreementSync.game.phase === 'STARTING_POSITION' &&
        agreementSync.game.startingProvinces[1] === 5 && agreementSync.game.startingConfirmed[1],
        'Rejoining guests must recover their province and confirmation');
    assert(agreementSync.game.startingArmy === 'full',
        'Rejoining guests must recover the host-selected starting army');
    assert(agreementSync.game.startingProvinceCount === 2 &&
        agreementSync.game.startingProvinceExtras[1][0] === 7,
        'Rejoining guests recover the province count and extra claims');
    multiplayer.requestStartingProvince(6);
    multiplayer.requestStartingConfirmation();
    assert(agreementsFinished === 0, 'Host must also select every starting province');
    multiplayer.requestStartingProvince(8);
    multiplayer.requestStartingConfirmation();
    assert(agreementsFinished === 1 && state.phase === 'PLANNING',
        'The final confirmation begins play exactly once');
    guest.emit('data', { type: 'starting-confirm', gameId: 3 });
    assert(agreementsFinished === 1, 'Duplicate confirmations must not restart play');

    state.planningTimeSeconds = 5;
    state.round = 1;
    state.plans = [[], [], [], []];
    state.committed = [false, false, false, false];
    ctx.PlanningTimer.start();
    const deadline = state.planningDeadline;
    state.board[0][0] = { id: 'timed-guest', player: 2, type: 'n',
        contents: [{ id: 'timed-unit', player: 2, type: 'n' }] };
    const timedPlan = [{ pieceId: 'timed-guest', from: [0, 0], to: [0, 1] }];
    guest.emit('data', { type: 'draft', gameId: 3, round: 1, plan: [] });
    assert(!state.committed[1], 'Draft updates do not commit a player');
    guest.emit('data', { type: 'draft', gameId: 3, round: 1, plan: timedPlan });
    assert(state.plans[1][0].pieceId === 'timed-guest', 'The host retains the latest validated private draft');
    multiplayer.onBoardRendered();
    guest.close();
    ctx.getDiplomacyPair(0, 1).requestedBy = 1;
    state.resourceTrades = [{ id: 777, from: 0, to: 1, give: { gold: 1 }, receive: {} }];
    now = deadline;
    const previousResolutions = resolutions;
    ctx.PlanningTimer.refresh();
    assert(state.committed[0] && state.committed[1] && resolutions === previousResolutions + 1,
        'The host auto-commits all active players at the exact deadline, including disconnected players');
    assert(state.plans[1][0].pieceId === 'timed-guest', 'Expiration commits the last received draft, not an empty plan');
    assert(ctx.getPendingAllianceRequests().length === 0 && state.resourceTrades.length === 0,
        'Expiration declines unanswered alliance and exchange requests and allows resolution');
    ctx.PlanningTimer.refresh();
    assert(resolutions === previousResolutions + 1, 'Timer expiration resolves only once');
    state.round++;
    multiplayer.beginNextRound();
    assert(state.planningDeadline === now + 5000 && state.phase === 'PLANNING',
        'Every online round receives a fresh simultaneous deadline');
    state.eliminated[0] = true;
    state.phase = 'COMMITTED';
    now += 5000;
    ctx.PlanningTimer.refresh();
    assert(resolutions === previousResolutions + 2 && state.committed[1],
        'An eliminated host still enforces the deadline for surviving players');
    ctx.PlanningTimer.stop();

    state.round = 3;
    state.phase = 'PLANNING';
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    state.committed = [false, false, false, false];
    state.plans = [[], [], [], []];
    state.movementPaths = [[], [], [], []];
    state.mercenaryContracts = [];
    state.mercenaryAuction = null;
    state.nextMercenaryAuctionId = 1;
    state.mercenaryPlanRevisions = [0, 0, 0, 0];
    state.resourceTrades = [];
    state.sieges = [];
    state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
    for (let index = 0; index < 2; index++) {
        state.board[index * 4][0] = {
            id: `mercenary-target-${index}`, player: index + 1, type: 'r',
            contents: [{
                id: `mercenary-tower-${index}`, player: index + 1, type: 'r',
                resourceStockpile: { gold: 50, food: 50, horse: 50, metal: 50, wood: 50, stone: 50 }
            }]
        };
    }
    ctx.refreshResourceTotals();
    state.planningTimeSeconds = 10;
    ctx.PlanningTimer.start();
    const beforeAuctionDeadline = state.planningDeadline;
    guest.open = true;
    relay.handlers.connection(guest);
    guest.emit('data', { type: 'join', name: 'Guest' });
    guest.emit('data', { type: 'mercenary', action: 'start', companyId: 'A', gameId: 2, round: 3 });
    assert(!state.mercenaryAuction, 'Mercenary requests reject stale match identities');
    guest.emit('data', { type: 'mercenary', action: 'start', companyId: 'A', gameId: 3, round: 3, player: 1 });
    const mercenaryAuctionId = state.mercenaryAuction.id;
    assert(state.mercenaryAuction.initiator === 2 && state.planningDeadline === beforeAuctionDeadline &&
        state.mercenaryAuction.startedAt === now,
        'The authenticated initiator starts an auction without adding fixed planning time');
    assert(document.getElementById('planning-countdown').innerText === '0:10',
        'Starting the auction immediately pauses the planning countdown');
    await multiplayer.toggleCommit();
    assert(!state.committed[0], 'The host cannot commit during an auction');
    const handBeforeAuction = state.luckyCards[1].length;
    guest.emit('data', { type: 'purchase', action: 'lucky', gameId: 3, round: 3 });
    guest.emit('data', { type: 'commit', plan: [], gameId: 3, round: 3 });
    assert(state.luckyCards[1].length === handBeforeAuction && !state.committed[1],
        'The host blocks purchases and commitments from guests during an auction');
    const mercenarySync = JSON.parse(JSON.stringify(guest.sent.filter(message => message.type === 'sync').at(-1)));
    guest.close();
    guest.open = true;
    relay.handlers.connection(guest);
    guest.emit('data', { type: 'join', name: 'Guest' });
    const rejoinedAuction = guest.sent.filter(message => message.type === 'sync').at(-1).game.mercenaryAuction;
    assert(rejoinedAuction.id === mercenaryAuctionId && rejoinedAuction.deadline === mercenarySync.game.mercenaryAuction.deadline,
        'Rejoining retains the exact auction identity and invitation deadline');
    await multiplayer.requestMercenaryAction('accept', null, mercenaryAuctionId);
    now += 10000;
    scheduledTimeouts.filter(timeout => !timeout.cleared && timeout.delay === 10000).at(-1).callback();
    assert(state.mercenaryAuction.stage === 'bidding', 'The host advances invitations using its own timer');
    assert(document.getElementById('planning-countdown').innerText === '0:10' && !ctx.PlanningTimer.expired(),
        'The planning countdown stays paused through invitations');
    const biddingDeadline = state.mercenaryAuction.deadline;
    await multiplayer.requestMercenaryAction('bid', null, mercenaryAuctionId);
    assert(state.mercenaryAuction.deadline === biddingDeadline + 3000,
        'The host extends the deadline for its own bid');
    guest.emit('data', { type: 'mercenary', action: 'bid', auctionId: mercenaryAuctionId, bidGold: 2, gameId: 3, round: 3 });
    assert(state.mercenaryAuction.leader === 2 && state.mercenaryAuction.extraGold === 2,
        'Host and guest bids share one serialized increasing gold price');
    assert(state.mercenaryAuction.deadline === biddingDeadline + 6000 &&
        guest.sent.filter(message => message.type === 'sync').at(-1).game.mercenaryAuction.deadline === biddingDeadline + 6000,
        'The guest bid extends the deadline and the host synchronizes it');
    ctx.PlanningTimer.refresh();
    assert(document.getElementById('planning-countdown').innerText === '0:10',
        'Bids do not alter the paused planning countdown');
    now += 21000;
    scheduledTimeouts.filter(timeout => !timeout.cleared && timeout.delay === 21000).at(-1).callback();
    assert(!state.mercenaryAuction && state.resources[1].gold === 42 &&
        state.mercenaryContracts[0].pendingPlacement,
        'The host settles the timed auction once and charges the full winning cost');
    assert(state.planningDeadline === beforeAuctionDeadline + 31000 &&
        document.getElementById('planning-countdown').innerText === '0:10',
        'Settlement resumes the planning countdown with the exact pre-auction time');
    const mercenaryPendingSync = JSON.parse(JSON.stringify(guest.sent.filter(message => message.type === 'sync').at(-1)));
    now += 1000;
    ctx.PlanningTimer.refresh();
    assert(document.getElementById('planning-countdown').innerText === '0:09',
        'The planning countdown decreases again after settlement');
    guest.emit('data', { type: 'mercenary', action: 'place', companyId: 'A',
        targetId: 'mercenary-target-0', gameId: 3, round: 3 });
    assert(state.mercenaryContracts[0].pendingPlacement, 'Guests cannot deploy into another player army');
    guest.emit('data', { type: 'mercenary', action: 'place', companyId: 'A',
        targetId: 'mercenary-target-1', gameId: 3, round: 3 });
    assert(!state.mercenaryContracts[0].pendingPlacement && state.board[4][0].contents.at(-1).mercenaryCompany === 'A',
        'A guest deploys the paid company through its authenticated room slot');
    const mercenaryPlacedSync = JSON.parse(JSON.stringify(guest.sent.filter(message => message.type === 'sync').at(-1)));
    guest.emit('data', { type: 'draft', plan: [], gameId: 3, round: 3, mercenaryPlanRevision: 0 });
    assert(guest.sent.some(message => message.type === 'notice' && message.text.includes('composition changed')),
        'In-flight stale drafts cannot resurrect orders cancelled by deployment');

    state.round = 6;
    ctx.PlanningTimer.start();
    await multiplayer.requestMercenaryAction('start', 'B');
    now += 10000;
    scheduledTimeouts.filter(timeout => !timeout.cleared && timeout.delay === 10000).at(-1).callback();
    assert(state.mercenaryContracts.some(contract => contract.companyId === 'B' && contract.pendingPlacement));
    now = state.planningDeadline;
    ctx.PlanningTimer.refresh();
    assert(state.board[0][0].contents.at(-1).mercenaryCompany === 'B' &&
        !state.mercenaryContracts.some(contract => contract.pendingPlacement),
        'Planning expiry automatically places paid mercenaries before resolving the round');
    ctx.PlanningTimer.stop();

    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();
    guest.close();
    setupMode.value = 'random';
    setupMode.handlers.change();
    document.getElementById('mp-count').handlers.change({ target: { value: '2' } });
    const roster = document.getElementById('mp-roster');
    let rows = roster.children.slice(-4);
    rows[1].children[2].handlers.click();
    assert(multiplayer.getPrivateChatState().roster[1].bot && multiplayer.getPrivateChatState().roster[1].connected,
        'The host can fill an open lobby slot with a bot');
    rows = roster.children.slice(-4);
    rows[1].children[2].handlers.click();
    assert(!multiplayer.getPrivateChatState().roster[1], 'The host can remove a bot before starting');
    rows = roster.children.slice(-4);
    rows[1].children[2].handlers.click();

    let botPlans = 0;
    state.botObjectives = [];
    ctx.getBotObservation = player => ({
        player, board: state.board.map(row => row.map(square => ctx.getSquarePieces(square)
            .map(piece => ({ ...piece, contents: ctx.getPieceContents(piece) })))),
        objectives: state.botObjectives, missions: null, luckyCards: [], retreating: [],
        provinceFood: state.provinceFood, provinceFoodOwners: state.provinceFoodOwners,
        provinceResources: state.provinceResources, provinceOwners: Array(16).fill(null),
        resources: state.resources, activePlayers: state.activePlayers, eliminated: state.eliminated,
        scores: state.scores, diplomacy: state.diplomacy, round: state.round, boardSize: state.boardSize,
        mapSeed: state.mapSeed,
        biomes: state.biomes, forceMarch: state.forceMarch[player - 1], sieges: state.sieges
    });
    ctx.BotPlayers = {
        plan() {
            botPlans++;
            const plan = [
                { pieceId: 'guest-piece', from: [0, 0], to: [0, 1] },
                { pieceId: 'guest-piece', from: [0, 0], to: [0, 2] }
            ];
            Object.defineProperty(plan, 'goalAssignments', { value: [1, 2].map(column => ({
                unitId: 'guest-piece::unit::0', pieceId: 'guest-piece', assignmentKey: 'mission:0',
                continuityKey: 'mission:0:hold-province:unit:::::5',
                square: [0, 3], lastSquare: [0, 0], completedSteps: column,
                orderFrom: [0, 0], orderTo: [0, column]
            })) });
            return plan;
        },
        wantsAlliance() { return true; },
        requiresHostility() { return false; },
        missionEventSatisfied() { return false; },
        keepEnemiesOutThreat() { return false; },
        spoilsChoice(view) { return view.player; },
        mercenaryTarget(view, eligible) { return eligible[0]; },
        tradeProposal() { return null; },
        purchaseAllowed() { return true; },
        planResourceReserve() { return {}; },
        purchasePriority() { return 0; },
        useBattleCard() { return false; },
        forceMarchTarget() { return null; },
        sabotageTarget() { return null; },
        acceptsTrade() { return true; },
        mercenaryBidLimit(view) { return view.resources[view.player - 1].gold >= 9 ? 3 : -1; },
        captureFate() { return 'keep'; }
    };
    ctx.canRefillProvinceFood = () => false;
    ctx.canPurchaseResourceAction = () => false;
    ctx.getLuckyUpgradeTargets = () => [];
    ctx.PLAYER_CODES = ['A', 'B', 'C', 'D', 'R'];
    state.round = 1;
    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    assert(starts === 4 && !state.committed[1] && botPlans === 0,
        'A bot match starts without planning before humans commit');
    await multiplayer.requestDiplomacy(1, 'request');
    assert(ctx.getDiplomacyPair(0, 1).status === 'allied' && !state.committed[1],
        'Bots respond to alliance requests before human commitment');
    const beforeBotResolution = resolutions;
    const botMatchCommit = multiplayer.toggleCommit();
    finishSave();
    await botMatchCommit;
    assert(botPlans === 1 && state.plans[1][0].pieceId === 'guest-piece' &&
        state.committed[1] && resolutions === beforeBotResolution + 1,
        'After the human commits, the host validates and commits the bot plan and resolves');
    assert(state.botGoalAssignments[1].some(assignment =>
        assignment.unitId === 'guest-piece::unit::0' && assignment.assignmentKey === 'mission:0' &&
        assignment.continuityKey === 'mission:0:hold-province:unit:::::5' &&
        assignment.completedSteps === 1) && state.botGoalAssignments[1].length === 1,
        'The host persists only the goal assignment attached to a validated bot move');
    state.pendingCapture = { id: 'bot-capture', player: 2, contents: [{ id: 'captured' }] };
    multiplayer.decideBotCaptures();
    assert(captureRequest.player === 2 && captureRequest.captureId === 'bot-capture' &&
        captureRequest.fate === 'keep', 'The host makes capture choices for a bot winner');
    state.pendingCapture = null;
    const originalDecideSpoils = ctx.decideAlliedSpoils;
    const botSpoilsVotes = [];
    ctx.decideAlliedSpoils = (player, id, action, target) => {
        botSpoilsVotes.push(target);
        state.pendingSpoils.choices[player] = target;
        if (state.pendingSpoils.participants.every(member =>
            state.pendingSpoils.choices[member] === target)) state.pendingSpoils = null;
        return true;
    };
    state.pendingSpoils = { id: 'bot-spoils', kind: 'castle', participants: [1, 2], choices: { 1: 1 } };
    multiplayer.syncAlliedState();
    assert(botSpoilsVotes.join(',') === '2,1' && !state.pendingSpoils,
        'Bots first vote independently, then concede to resolve a disagreement with a human');
    ctx.decideAlliedSpoils = originalDecideSpoils;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    setupMode.value = 'agreement';
    setupMode.handlers.change();
    provinceCount.value = '1';
    provinceCount.handlers.change();
    state.provinceResources = Array(16).fill(null);
    state.provinceResources[6] = { type: 'food' };
    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    assert(starts === 5 && state.startingConfirmed[1] && state.startingProvinces[1] === 6 &&
        !state.startingConfirmed[0], 'Bots select a food province and confirm in agreement mode');
    const humanProvince = state.startingProvinces[1] === 0 ? 1 : 0;
    multiplayer.requestStartingProvince(humanProvince);
    multiplayer.requestStartingConfirmation();
    assert(state.phase === 'PLANNING' && state.startingConfirmed[0],
        'The human confirmation finishes agreement with a bot');
    ctx.getBattleCandidateData = new Function('ctx', `with (ctx) {
        ${readSource('js/constants.js')}
        ${readSource('js/models.js')}
        ${readSource('js/battle-rules.js')}
        return getBattleCandidateData;
    }`)(ctx);
    const realBots = new Function('ctx', `with (ctx) {
        ${readSource('js/constants.js')}
        ${readSource('js/bot-players.js')}
        return BotPlayers;
    }`)(ctx);
    ctx.BotPlayers.plan = view => { botPlans++; return realBots.plan(view); };
    ctx.BotPlayers.mercenaryBidLimit = realBots.mercenaryBidLimit;
    ctx.BotPlayers.mercenaryTarget = realBots.mercenaryTarget;
    ctx.BotPlayers.tradeProposal = realBots.tradeProposal;
    ctx.BotPlayers.purchaseAllowed = realBots.purchaseAllowed;
    ctx.BotPlayers.planResourceReserve = realBots.planResourceReserve;
    ctx.BotPlayers.purchasePriority = realBots.purchasePriority;
    ctx.BotPlayers.mayUseHostileAction = realBots.mayUseHostileAction;
    ctx.BotPlayers.useBattleCard = realBots.useBattleCard;
    ctx.BotPlayers.forceMarchTarget = realBots.forceMarchTarget;
    ctx.BotPlayers.sabotageTarget = realBots.sabotageTarget;
    ctx.BotPlayers.stopSignTarget = realBots.stopSignTarget;
    ctx.BotPlayers.harassTarget = realBots.harassTarget;
    ctx.BotPlayers.rallyHomeTarget = realBots.rallyHomeTarget;
    ctx.BotPlayers.bishopVeilTarget = realBots.bishopVeilTarget;
    ctx.BotPlayers.watchtowerTarget = realBots.watchtowerTarget;
    ctx.BotPlayers.rebelPawnTarget = realBots.rebelPawnTarget;
    ctx.BotPlayers.keepEnemiesOutThreat = realBots.keepEnemiesOutThreat;
    ctx.BotPlayers.requiresHostility = realBots.requiresHostility;
    ctx.BotPlayers.captureFate = realBots.captureFate;
    ctx.BotPlayers.missionEventSatisfied = realBots.missionEventSatisfied;
    const captureObservation = ctx.getBotObservation;
    const originalBattleOptions = ctx.getBattleLuckyCardOptions;
    const originalLuckyCards = state.luckyCards;
    let visibleEnemyUnits = 1;
    ctx.getBotObservation = player => {
        const view = captureObservation(player);
        const board = view.board.map(row => row.map(() => []));
        board[3][3] = [{ id: 'side-2', player: 2, type: 'p', inspectable: true,
            contents: Array.from({ length: 8 }, (_, index) =>
                ({ id: `own-visible-${index}`, player: 2, type: 'p' })) }];
        board[3][4] = [{ id: 'side-1', player: 1, type: 'p', inspectable: true,
            contents: Array.from({ length: visibleEnemyUnits }, (_, index) =>
                ({ id: `enemy-visible-${index}`, player: 1, type: 'p' })) }];
        const biomes = view.biomes.map(row => [...row]);
        biomes[3][4] = 'forest';
        return { ...view, board, biomes, diplomacy: [] };
    };
    ctx.getBattleLuckyCardOptions = () => [{ player: 2, cardType: 'ambush-ward' }];
    state.luckyCards = [[], [{ id: 'bot-ward', type: 'ambush-ward' }], [], []];
    const battleSide = (player, count, stationary = false) => ({
        player, pieceId: `side-${player}`, terrainBonus: stationary ? 0.25 : 0,
        to: [3, 4], isStationary: stationary,
        contents: Array.from({ length: count }, (_, i) => ({ id: `${player}-${i}`, player, type: 'p' }))
    });
    state.pendingBattle = { id: 'bot-battle', group: { targetSquare: [3, 4], candidates: [
        battleSide(2, 8), battleSide(1, 1, true)
    ] } };
    battleCardRequest = null;
    multiplayer.useBotBattleCards('stale-battle');
    assert(!battleCardRequest && state.luckyCards[1].some(card => card.id === 'bot-ward'),
        'The host ignores a stale battle-card prompt without spending the card');
    multiplayer.useBotBattleCards('bot-battle');
    assert(!battleCardRequest, 'The host saves a bot ward in a lopsided battle');
    visibleEnemyUnits = 2;
    state.pendingBattle.group.candidates = [battleSide(2, 2), battleSide(1, 2, true)];
    multiplayer.useBotBattleCards('bot-battle');
    assert(battleCardRequest?.cardId === 'bot-ward' && battleCardRequest.player === 2,
        'The host uses a bot ward in a consequential battle');
    state.pendingBattle = null;
    state.luckyCards = originalLuckyCards;
    ctx.getBattleLuckyCardOptions = originalBattleOptions;
    ctx.getBotObservation = captureObservation;
    ctx.getBotObservation = player => ({
        ...captureObservation(player),
        missions: { missions: [
            { kind: 'capture-unit', status: 'active', targetUnit: { id: 'enemy' }, points: 3 },
            { kind: 'kill-unit', status: 'active', targetUnit: { id: 'enemy' }, points: 3 }
        ] }
    });
    state.pendingCapture = { id: 'mission-capture', player: 2, contents: [{ id: 'enemy' }] };
    multiplayer.decideBotCaptures();
    assert(captureRequest.fate === 'keep', 'The host keeps a capture needed for compatible missions');
    ctx.getBotObservation = player => ({
        ...captureObservation(player),
        missions: { missions: [{ kind: 'kill-unit', status: 'active', targetUnit: { id: 'enemy' } }] }
    });
    multiplayer.decideBotCaptures();
    assert(captureRequest.fate === 'execute', 'The host applies a bot execution for its kill mission');
    state.pendingCapture = null;
    ctx.getBotObservation = captureObservation;
    state.biomes = Array.from({ length: 16 }, () => Array(16).fill('plains'));
    state.board[0][3] = { id: 'bot-target', player: 0, type: 'r',
        contents: [{ id: 'bot-target-tower', player: 0, type: 'r', gate: [0, -1] }] };
    state.planningTimeSeconds = 5;
    state.plans = [[], [], [], []];
    state.committed = [false, false, false, false];
    ctx.PlanningTimer.start();
    now = state.planningDeadline;
    const beforeBotExpiry = resolutions;
    ctx.PlanningTimer.refresh();
    assert(botPlans === 2 && state.committed[1] && state.plans[1][0]?.pieceId === 'guest-piece' &&
        resolutions === beforeBotExpiry + 1,
        'At the deadline the host validates a real bot plan before committing and resolving');
    ctx.PlanningTimer.stop();
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    provinceCount.value = '4';
    provinceCount.handlers.change();
    state.provinceResources = Array(16).fill(null);
    state.provinceResources[6] = { type: 'food' };
    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    assert(state.startingProvinces[1] === 6 && !state.startingConfirmed[1] &&
        state.startingProvinceExtras[1].length === 0, 'Bots choose only one province before humans');
    for (let round = 1; round <= 4; round++) {
        const botChoices = ctx.getStartingProvinceChoices(1);
        assert(botChoices.length === round, 'Each bot chooses exactly once per round');
        const claimed = state.activePlayers.flatMap((active, index) =>
            active ? ctx.getStartingProvinceChoices(index) : []);
        const human = Array.from({ length: 16 }, (_, index) => index).find(index => !claimed.includes(index));
        if (round > 1) {
            const oldCapital = state.startingProvinces[0];
            multiplayer.requestStartingProvince(oldCapital);
            assert(state.startingProvinces[0] === oldCapital, 'Earlier rounds remain locked');
        }
        multiplayer.requestStartingProvince(human);
        assert(ctx.getStartingProvinceChoices(0).length === round, 'Humans choose one province per round');
        if (round < 4) {
            const newBotChoices = ctx.getStartingProvinceChoices(1);
            const next = newBotChoices.at(-1);
            const distance = (a, b) => Math.max(Math.abs(Math.floor(a / 4) - Math.floor(b / 4)),
                Math.abs(a % 4 - b % 4));
            const free = Array.from({ length: 16 }, (_, index) => index)
                .filter(index => !claimed.includes(index) && index !== human);
            const nearest = province => Math.min(...botChoices.map(choice => distance(province, choice)));
            assert(newBotChoices.length === round + 1 &&
                nearest(next) === Math.min(...free.map(nearest)),
            'The next bot province is adjacent or as close as possible to its existing territory');
        }
    }
    assert(state.startingConfirmed[1] && !state.startingConfirmed[0], 'Bots confirm only after their final pick');
    multiplayer.requestStartingProvince(null);
    assert(ctx.getStartingProvinceChoices(0).length === 4, 'The final completed round is locked');
    multiplayer.requestStartingConfirmation();
    assert(state.phase === 'PLANNING', 'All rounds and human confirmation finish agreement');
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('mp-count').handlers.change({ target: { value: '4' } });
    provinceCount.value = '2';
    provinceCount.handlers.change();
    const secondHuman = new FakeConnection('second-human');
    relay.handlers.connection(secondHuman);
    secondHuman.emit('data', { type: 'join', name: 'Second human' });
    rows = roster.children.slice(-4);
    rows[3].children[2].handlers.click();
    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    assert(ctx.getStartingProvinceChoices(1).length === 1 && ctx.getStartingProvinceChoices(3).length === 1,
        'Each bot chooses exactly one province before humans');
    const gameId = secondHuman.sent.filter(message => message.type === 'sync').at(-1).gameId;
    const freeProvince = () => {
        const claimed = state.activePlayers.flatMap((active, index) =>
            active ? ctx.getStartingProvinceChoices(index) : []);
        return Array.from({ length: 16 }, (_, index) => index).find(index => !claimed.includes(index));
    };
    multiplayer.requestStartingProvince(freeProvince());
    const firstChoice = state.startingProvinces[0];
    multiplayer.requestStartingProvince(freeProvince());
    assert(ctx.getStartingProvinceChoices(0).length === 1 && ctx.getStartingProvinceChoices(1).length === 1,
        'A human cannot pick twice or advance the bots while another human is choosing');
    multiplayer.requestStartingProvince(null);
    assert(state.startingProvinces[0] === null, 'The current round can be revised before everyone chooses');
    multiplayer.requestStartingProvince(firstChoice);
    secondHuman.emit('data', { type: 'starting-province', gameId, province: freeProvince() });
    assert(ctx.getStartingProvinceChoices(1).length === 2 && ctx.getStartingProvinceChoices(3).length === 2,
        'The next round gives each bot one choice after every human chooses');
    secondHuman.close();
    multiplayer.requestStartingProvince(freeProvince());
    multiplayer.requestStartingConfirmation();
    assert(!state.startingConfirmed[0] && state.phase === 'STARTING_POSITION',
        'A disconnected human is not skipped and confirmation waits for the final round');
    const rejoined = new FakeConnection('second-human');
    relay.handlers.connection(rejoined);
    rejoined.emit('data', { type: 'join', name: 'Second human' });
    const restored = rejoined.sent.filter(message => message.type === 'sync').at(-1);
    assert(restored.game.startingProvinceExtras[1].length === 1 &&
        restored.game.startingProvinces[2] !== null && restored.roster[1].bot,
    'Rejoining restores bot and human selections for the active round');
    rejoined.emit('data', { type: 'starting-province', gameId, province: freeProvince() });
    multiplayer.requestStartingConfirmation();
    assert(state.phase === 'STARTING_POSITION', 'The host confirmation waits for the other human');
    rejoined.emit('data', { type: 'starting-confirm', gameId });
    assert(state.phase === 'PLANNING', 'Both humans confirm after the final round');
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();
    rejoined.close();
    rows = roster.children.slice(-4);
    rows[3].children[2].handlers.click();
    document.getElementById('mp-count').handlers.change({ target: { value: '2' } });
    provinceCount.value = '1';
    provinceCount.handlers.change();

    setupMode.value = 'random';
    setupMode.handlers.change();
    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 3;
    state.biomes = Array.from({ length: 16 }, () => Array(16).fill('plains'));
    state.board[0][0].contents = [
        { id: 'bot-mercenary-source', player: 2, type: 'p' },
        { id: 'bot-king', player: 2, type: 'k',
            resourceStockpile: { gold: 20, food: 20, metal: 20, wood: 20, stone: 20, horse: 20 } }
    ];
    state.board[0][3] = { id: 'bot-target', player: 0, type: 'r',
        contents: [{ id: 'bot-target-tower', player: 0, type: 'r', gate: [0, -1] }] };
    ctx.refreshResourceTotals();
    state.planningTimeSeconds = 10;
    ctx.PlanningTimer.start();
    const beforeBotAuction = resolutions;
    const botAuctionCommit = multiplayer.toggleCommit();
    finishSave();
    await botAuctionCommit;
    assert(state.mercenaryAuction?.initiator === 2 && state.mercenaryAuction.companyId === 'A' &&
        resolutions === beforeBotAuction, 'A bot can initiate an eligible mercenary auction');
    now += 10000;
    scheduledTimeouts.filter(timeout => !timeout.cleared && timeout.delay === 10000).at(-1).callback();
    assert(!state.mercenaryAuction && state.mercenaryContracts[0]?.player === 2 &&
        !state.mercenaryContracts[0].pendingPlacement && resolutions === beforeBotAuction + 1,
        'An uncontested bot mercenary is deployed and planning resumes automatically');
    ctx.PlanningTimer.stop();
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('mp-count').handlers.change({ target: { value: '3' } });
    for (const index of [1, 2]) {
        if (multiplayer.getPrivateChatState().roster[index]?.bot) continue;
        rows = roster.children.slice(-4);
        rows[index].children[2].handlers.click();
    }
    assert(multiplayer.getPrivateChatState().roster[1]?.bot &&
        multiplayer.getPrivateChatState().roster[2]?.bot,
    'The host can run two bots in the same mercenary auction');
    setupMode.value = 'random';
    setupMode.handlers.change();
    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 3;
    state.board[0][0] = { id: 'competing-bot-two', player: 2, type: 'r', contents: [
        { id: 'competing-bot-two-tower', player: 2, type: 'r', castleId: 'competing-bot-two' },
        { id: 'competing-bot-two-king', player: 2, type: 'k',
            resourceStockpile: { gold: 20, food: 20, metal: 20, wood: 20, stone: 20, horse: 20 } }
    ] };
    state.board[2][2] = { id: 'competing-bot-three', player: 3, type: 'r', contents: [
        { id: 'competing-bot-three-tower', player: 3, type: 'r', castleId: 'competing-bot-three' },
        { id: 'competing-bot-three-king', player: 3, type: 'k',
            resourceStockpile: { gold: 20, food: 20, metal: 20, wood: 20, stone: 20, horse: 20 } }
    ] };
    state.eliminated[2] = false;
    ctx.refreshResourceTotals();
    const previousBotPlan = ctx.BotPlayers.plan;
    const previousBidLimit = ctx.BotPlayers.mercenaryBidLimit;
    ctx.BotPlayers.plan = () => [];
    ctx.BotPlayers.mercenaryBidLimit = view =>
        view.resources[view.player - 1].gold >= 9 ? view.player === 3 ? 3 : 2 : -1;
    state.planningTimeSeconds = 10;
    ctx.PlanningTimer.start();
    const beforeCompetingAuction = resolutions;
    const competingAuctionCommit = multiplayer.toggleCommit();
    finishSave();
    await competingAuctionCommit;
    assert(state.mercenaryAuction?.initiator === 2 &&
        state.mercenaryAuction.responses[2] === 'accepted',
    "A second bot accepts the first bot's invitation");
    now += 10000;
    scheduledTimeouts.filter(timeout => !timeout.cleared && timeout.delay === 10000).at(-1).callback();
    const winningStack = state.board.flat(2).find(piece => piece &&
        piece.contents.some(unit => unit.mercenaryCompany === 'A'));
    assert(!state.mercenaryAuction && state.mercenaryContracts.length === 1 &&
        state.mercenaryContracts[0].player === 3 && !state.mercenaryContracts[0].pendingPlacement &&
        winningStack?.player === 3,
    'Competing bots settle the bid, deploy the winner, and leave no pending auction or placement');
    assert(state.resources[1].gold === 20, 'The losing bot pays nothing');
    assert(state.resources[2].gold === 11, 'The winning bot pays only its final accepted bid');
    assert(resolutions === beforeCompetingAuction + 1,
        'Competing bot bids and placement progress through normal round resolution');
    ctx.BotPlayers.plan = previousBotPlan;
    ctx.BotPlayers.mercenaryBidLimit = previousBidLimit;
    ctx.PlanningTimer.stop();
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();
    if (multiplayer.getPrivateChatState().roster[2]?.bot) {
        rows = roster.children.slice(-4);
        rows[2].children[2].handlers.click();
    }
    document.getElementById('mp-count').handlers.change({ target: { value: '2' } });

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.board[0][0] = { id: 'guest-piece', player: 2, type: 'r', contents: [
        { id: 'already-upgraded', player: 2, type: 'r', castleId: 'old-castle', gate: [0, 1] }
    ] };
    state.board[3][3] = { id: 'fresh-piece', player: 2, type: 'r', contents: [
        { id: 'fresh-tower', player: 2, type: 'r', castleId: 'new-castle', gate: [0, 1] }
    ] };
    const originalObservation = ctx.getBotObservation;
    ctx.getBotObservation = player => ({
        ...originalObservation(player),
        provinceCells: Array(16 * 16).fill(0),
        provinceOwners: [2, ...Array(15).fill(null)],
        provinceResources: [[
            { type: 'food', productionUpgraded: true },
            { type: 'wood', productionUpgraded: true },
            { type: 'stone', productionUpgraded: false }
        ]],
        resources: state.resources.map((stock, index) => index === player - 1
            ? { ...stock, gold: 5, food: 20 } : stock),
        objectives: [{ kind: 'builder', points: 5 }, { kind: 'richest', points: 2 }],
        builderProgress: { castles: ['old-castle', 'prior-castle'], resources: ['0:0', '0:1'] }
    });
    const originalBotPlan = ctx.BotPlayers.plan;
    const originalPurchaseAllowed = ctx.BotPlayers.purchaseAllowed;
    const originalPlanResourceReserve = ctx.BotPlayers.planResourceReserve;
    ctx.BotPlayers.plan = () => [];
    let economyReserve = null;
    ctx.BotPlayers.planResourceReserve = () => ({ food: 1, wood: 1 });
    ctx.BotPlayers.purchaseAllowed = (...args) => {
        economyReserve = args[3];
        return originalPurchaseAllowed(...args);
    };
    const originalCanStartMercenary = ctx.canStartMercenaryPurchase;
    const originalPurchaseResourceAction = ctx.purchaseResourceAction;
    ctx.canStartMercenaryPurchase = () => false;
    ctx.canPurchaseResourceAction = (player, action) => action === 'castle';
    const originalRefill = ctx.refillProvinceFood;
    state.provinceFood = [2, 1, ...Array(14).fill(null)];
    state.provinceFoodOwners = [2, 2, ...Array(14).fill(null)];
    const refilled = [];
    ctx.canRefillProvinceFood = () => refilled.length === 0;
    ctx.refillProvinceFood = (player, province) => {
        refilled.push(province);
        return true;
    };
    let purchasedCastle;
    let purchaseCount = 0;
    ctx.purchaseResourceAction = (player, action, target) => {
        purchasedCastle = target;
        purchaseCount++;
        return true;
    };
    state.round++;
    multiplayer.beginNextRound();
    assert(!state.committed[0] && !state.committed[1] && purchasedCastle === 'fresh-tower',
        'Bots prepare once during planning without committing before humans');
    assert(economyReserve?.food === 1 && economyReserve?.wood === 1,
        'Bot economy passes its planned-siege resource reserve to purchase evaluation');
    await multiplayer.requestDiplomacy(1, 'request');
    assert(purchaseCount === 1, 'A later request does not repeat the bot preparation');
    const builderCommit = multiplayer.toggleCommit();
    finishSave();
    await builderCommit;
    assert(purchasedCastle === 'fresh-tower',
        'A higher-value Builder goal permits spending reserved gold on an uncredited castle');
    assert(refilled.length === 1 && refilled[0] === 1,
        'Bots give scarce food to the province closest to rebellion first');
    ctx.getBotObservation = originalObservation;
    ctx.BotPlayers.plan = originalBotPlan;
    ctx.BotPlayers.purchaseAllowed = originalPurchaseAllowed;
    ctx.BotPlayers.planResourceReserve = originalPlanResourceReserve;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    ctx.canPurchaseResourceAction = () => false;
    ctx.canRefillProvinceFood = () => false;
    ctx.refillProvinceFood = originalRefill;
    ctx.purchaseResourceAction = originalPurchaseResourceAction;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 20;
    state.provinceFood = [2, 5, 2, ...Array(13).fill(null)];
    state.provinceFoodOwners = [2, 1, 1, ...Array(13).fill(null)];
    state.luckyCards[1] = [
        { id: 'harvest-1', type: 'harvest' }, { id: 'harvest-2', type: 'harvest' },
        { id: 'rally-1', type: 'rally-home' }, { id: 'rally-2', type: 'rally-home' },
        { id: 'sabotage-1', type: 'sabotage' }, { id: 'sabotage-2', type: 'sabotage' },
        { id: 'blacksmith-gift', type: 'blacksmith-gift' },
        { id: 'builders-tax-cut', type: 'builders-tax-cut' }
    ];
    state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
    const tower = { id: 'upgrade-tower', player: 2, type: 'r', castleId: 'upgrade-tower' };
    const royal = { id: 'upgrade-king', player: 2, type: 'k' };
    state.board[1][1] = { id: 'castle-for-upgrade', player: 2, type: 'r', contents: [tower, royal] };
    state.board[2][2] = { id: 'upgrade-enemy', player: 1, type: 'p',
        contents: [{ id: 'upgrade-attacker', player: 1, type: 'p' }], inspectable: true };
    const originalLuckyUpgrades = ctx.getLuckyUpgradeTargets;
    ctx.getLuckyUpgradeTargets = () => [{ action: 'castle', unit: tower }, { action: 'armour', unit: royal }];
    state.retreating[1] = [
        { id: 'retreat-1', reentryRound: 25 }, { id: 'retreat-2', reentryRound: 24 }
    ];
    ctx.getBotObservation = player => ({
        ...originalObservation(player),
        luckyCards: state.luckyCards[player - 1].map(card => ({ ...card })),
        retreating: state.retreating[player - 1].map(entry => ({ ...entry })),
        provinceFood: [...state.provinceFood],
        provinceFoodOwners: [...state.provinceFoodOwners],
        missions: { missions: state.botMissions || [] },
        provinceOwners: [...state.provinceFoodOwners]
    });
    const originalUseLuckyCard = ctx.useLuckyCard;
    const cardUses = [];
    ctx.useLuckyCard = (player, id, target) => {
        const card = state.luckyCards[player - 1].find(entry => entry.id === id);
        cardUses.push({ type: card.type, target });
        if (card.type === 'harvest') state.provinceFood[0] = 6;
        if (card.type === 'rally-home') {
            state.retreating[player - 1].find(entry => entry.id === target).reentryRound = state.round;
        }
        if (card.type === 'sabotage') {
            state.provinceFood[target] = Math.max(0, state.provinceFood[target] - 2);
            if (!state.provinceFood[target]) state.provinceFoodOwners[target] = null;
        }
        state.luckyCards[player - 1] = state.luckyCards[player - 1].filter(entry => entry.id !== id);
        return null;
    };
    ctx.BotPlayers.plan = () => [];
    ctx.canStartMercenaryPurchase = () => false;
    state.round++;
    multiplayer.beginNextRound();
    assert(cardUses.filter(entry => entry.type === 'harvest').length === 1 &&
        state.luckyCards[1].some(card => card.id === 'harvest-2'),
    'Bots retain duplicate harvest cards once provinces have been refilled');
    assert(cardUses.filter(entry => entry.type === 'rally-home').map(entry => entry.target).join(',') ===
        'retreat-1,retreat-2', 'Bots rally different retreating armies after each card');
    assert(cardUses.filter(entry => entry.type === 'sabotage').map(entry => entry.target).join(',') === '2,1',
        'Bots reconsider sabotage targets after a province rebels');
    assert(cardUses.find(entry => entry.type === 'blacksmith-gift')?.target === 'armour:upgrade-king',
        'Bots use Blacksmith Gift on a threatened royal when that has higher defensive value');
    assert(cardUses.find(entry => entry.type === 'builders-tax-cut')?.target === 'castle:upgrade-tower',
        'Bots use Builders Tax Cut on an eligible Castle');
    const hostileCardTypes = ['burglar', 'harass', 'immobilize', 'sabotage'];
    state.luckyCards[1] = hostileCardTypes.map((type, index) => ({
        id: `pacifist-${type}-${index}`, type
    }));
    state.botObjectives = [{ kind: 'pacifist', attackedPlayer: false }];
    const pacifistCardUses = cardUses.length;
    state.round++;
    multiplayer.beginNextRound();
    assert(cardUses.length === pacifistCardUses &&
        state.luckyCards[1].length === hostileCardTypes.length,
    'Pacifists retain hostile special-action cards instead of using them against opponents');
    state.botObjectives = [];
    const targetedCardTypes = ['harass', 'immobilize', 'watchtower', 'rebel-pawn'];
    state.luckyCards[1] = targetedCardTypes.map((type, index) => ({
        id: `no-attack-${type}-${index}`, type
    }));
    state.botMissions = [];
    const targetedObservation = ctx.getBotObservation;
    ctx.getBotObservation = player => {
        const view = targetedObservation(player);
        const remaining = state.luckyCards[player - 1].map(card => card.type);
        return {
            ...view,
            provinceCells: Array(16 * 16).fill(1),
            provinceOwners: [2, 1, ...Array(14).fill(null)],
            visibility: Array.from({ length: 16 }, () =>
                Array(16).fill(!remaining.includes('watchtower'))),
            biomes: Array.from({ length: 16 }, () => Array(16).fill('plains'))
        };
    };
    const beforeTargetedCards = cardUses.length;
    state.round++;
    multiplayer.beginNextRound();
    assert(cardUses.slice(beforeTargetedCards).map(entry => entry.type).join(',') ===
        targetedCardTypes.join(','),
    'The host card path uses targeted hostile cards when their opponent is permitted');
    assert(cardUses.filter(entry => ['watchtower', 'rebel-pawn'].includes(entry.type))
        .every(entry => typeof entry.target === 'string'),
    'The host supplies legal square targets for Watchtower and Incite Rebellion');
    state.luckyCards[1] = targetedCardTypes.map((type, index) => ({
        id: `no-attack-${type}-${index}`, type
    }));
    state.botMissions = [{ kind: 'no-attack-player', status: 'active', targetPlayer: 1 }];
    const beforeNoAttackCards = cardUses.length;
    state.round++;
    multiplayer.beginNextRound();
    assert(cardUses.length === beforeNoAttackCards &&
        state.luckyCards[1].length === targetedCardTypes.length,
    'The host card path retains targeted hostile cards prohibited by a no-attack mission');
    state.botMissions = [];
    ctx.getBotObservation = targetedObservation;
    const veilBishop = { id: 'host-veil-bishop', player: 2, type: 'b' };
    state.board[1][1].contents.push(veilBishop);
    state.luckyCards[1] = [{ id: 'host-veil-card', type: 'bishop-invisibility' }];
    const veilObservation = ctx.getBotObservation;
    let veilThreatVisible = false;
    ctx.getBotObservation = player => {
        const view = veilObservation(player);
        const board = view.board.map(row => row.map(cell => [...cell]));
        board[2][2] = veilThreatVisible ? [{
            id: 'host-veil-threat', player: 1, type: 'p', inspectable: true,
            contents: [{ id: 'host-veil-threat-pawn', player: 1, type: 'p' }]
        }] : [];
        return { ...view, board };
    };
    const beforeVeilCard = cardUses.length;
    state.round++;
    multiplayer.beginNextRound();
    assert(cardUses.length === beforeVeilCard &&
        state.luckyCards[1].some(card => card.id === 'host-veil-card'),
    'The host retains Bishop Veil when no visible threat can be affected');
    veilThreatVisible = true;
    state.round++;
    multiplayer.beginNextRound();
    assert(cardUses.slice(beforeVeilCard).some(entry =>
        entry.type === 'bishop-invisibility' && entry.target === veilBishop.id) &&
        !state.luckyCards[1].some(card => card.id === 'host-veil-card'),
    'The host uses Bishop Veil when a visible threat makes concealment consequential');
    ctx.getBotObservation = targetedObservation;
    const intelCardTypes = ['expose-ambition', 'steal-mission-plans', 'spy-plans'];
    state.luckyCards[1] = intelCardTypes.map((type, index) => ({
        id: `intel-${type}-${index}`, type
    }));
    const intelUses = cardUses.length;
    state.round++;
    multiplayer.beginNextRound();
    assert(cardUses.length === intelUses &&
        state.luckyCards[1].length === intelCardTypes.length,
    'Bots preserve information-only cards they do not use to make decisions');
    state.luckyCards[1] = [];
    const usesWithoutCards = cardUses.length;
    state.round++;
    multiplayer.beginNextRound();
    assert(cardUses.length === usesWithoutCards,
        'Bots do not issue Lucky Card actions when their hand is empty');
    ctx.useLuckyCard = originalUseLuckyCard;
    ctx.getLuckyUpgradeTargets = originalLuckyUpgrades;
    ctx.getBotObservation = originalObservation;
    ctx.BotPlayers.plan = originalBotPlan;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 3;
    const conquerPair = ctx.getDiplomacyPair(0, 1);
    conquerPair.status = 'allied';
    conquerPair.changedRound = 1;
    ctx.getBotObservation = player => ({
        ...originalObservation(player),
        objectives: [{ kind: 'defeat', targetPlayer: 1, completed: false }],
        resources: [null, state.resources[1], null, null]
    });
    ctx.BotPlayers.plan = () => [];
    ctx.canStartMercenaryPurchase = () => false;
    const conquerCommit = multiplayer.toggleCommit();
    finishSave();
    await conquerCommit;
    assert(conquerPair.status === 'war',
        'A bot ends an alliance that blocks its active named Defeat objective');
    ctx.getBotObservation = originalObservation;
    ctx.BotPlayers.plan = originalBotPlan;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 2;
    state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
    state.board[1][1] = { id: 'split-army', player: 2, type: 'p', contents: [
        { id: 'resting-pawn', player: 2, type: 'p' },
        { id: 'mission-horse', player: 2, type: 'n' }
    ] };
    ctx.getBotObservation = player => ({
        ...originalObservation(player),
        missions: { missions: [{ kind: 'hold-province', status: 'active',
            targetUnit: { id: 'mission-horse' }, province: 5 }] }
    });
    ctx.canStartMercenaryPurchase = () => false;
    const splitCommit = multiplayer.toggleCommit();
    finishSave();
    await splitCommit;
    assert(state.committed[1] && state.plans[1].some(order => order.isUnmerge &&
        order.sourcePieceId === 'split-army' && order.unitIds.length === 1 &&
        order.unitIds[0] === 'mission-horse'),
    'The host validates a real bot splitting a horse from a resting pawn');
    ctx.getBotObservation = originalObservation;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round++;
    state.resourceTrades = [];
    state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
    state.board[0][0] = { id: 'trade-bot', player: 2, type: 'k', contents: [
        { id: 'trade-bot-king', player: 2, type: 'k', resourceStockpile: { food: 0, wood: 5 } }
    ] };
    state.board[4][4] = { id: 'trade-human', player: 1, type: 'k', contents: [
        { id: 'trade-human-king', player: 1, type: 'k', resourceStockpile: { food: 1 } }
    ] };
    ctx.refreshResourceTotals();
    ctx.BotPlayers.plan = () => [];
    ctx.canStartMercenaryPurchase = () => false;
    let pendingTradePurchases = 0;
    ctx.canPurchaseResourceAction = () => true;
    ctx.purchaseResourceAction = () => { pendingTradePurchases++; return true; };
    state.provinceFood = [1, ...Array(15).fill(null)];
    state.provinceFoodOwners = [2, ...Array(15).fill(null)];
    ctx.canRefillProvinceFood = (player, province) => player === 2 && province === 0 &&
        state.provinceFood[0] < 3 && state.resources[1].food > 0;
    ctx.refillProvinceFood = (player, province) => {
        state.board[0][0].contents[0].resourceStockpile.food--;
        state.provinceFood[province]++;
        ctx.refreshResourceTotals();
        return true;
    };
    const originalAcceptsTrade = ctx.BotPlayers.acceptsTrade;
    ctx.BotPlayers.acceptsTrade = realBots.acceptsTrade;
    await multiplayer.requestResourceTrade(1, 'propose',
        { give: { food: 1 }, receive: { wood: 5 } });
    assert(!state.resourceTrades.some(trade => trade.from === 0) &&
        state.resources[1].wood === 5 && state.resources[0].food === 1,
    'A bot declines an unfair human exchange without transferring resources');
    const foodTrade = state.resourceTrades.find(trade => trade.from === 1 && trade.to === 0);
    assert(foodTrade && foodTrade.receive.food === 1 && foodTrade.give.wood === 1 &&
        !state.committed[0] && !state.committed[1],
    'A hungry bot proposes an exchange while the human is still planning');
    assert(pendingTradePurchases === 0,
        'The bot does not spend resources promised in an outstanding exchange');
    const singleResourceCommit = multiplayer.toggleCommit();
    finishSave();
    await singleResourceCommit;
    assert(!state.committed[1], 'A bot waits for its pending direct exchange before committing');
    await multiplayer.requestResourceTrade(1, 'accept', null, foodTrade.id);
    assert(state.provinceFood[0] === 2 && state.resources[1].food === 0 && state.committed[1],
        'The bot uses received food to refill its province before committing');
    ctx.canRefillProvinceFood = () => false;
    ctx.refillProvinceFood = originalRefill;
    ctx.canPurchaseResourceAction = () => false;
    ctx.purchaseResourceAction = originalPurchaseResourceAction;
    ctx.BotPlayers.acceptsTrade = originalAcceptsTrade;
    state.provinceFood = [4, ...Array(15).fill(null)];
    state.provinceFoodOwners = [2, ...Array(15).fill(null)];
    ctx.BotPlayers.plan = originalBotPlan;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 3;
    state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
    state.biomes = Array.from({ length: 16 }, () => Array(16).fill('plains'));
    state.board[1][1] = { id: 'capital', player: 2, type: 'r', contents: [
        { id: 'capital-tower', player: 2, type: 'r', castleId: 'capital-tower', gate: [0, 1] },
        { id: 'capital-king', player: 2, type: 'k' }
    ] };
    state.board[1][3] = { id: 'reinforcements', player: 2, type: 'n', contents: [
        { id: 'reinforcement', player: 2, type: 'n' }
    ] };
    state.board[3][1] = { id: 'threat', player: 1, type: 'p',
        contents: [{ id: 'attacker', player: 1, type: 'p' }] };
    ctx.getBotObservation = player => ({
        ...originalObservation(player),
        objectives: [{ kind: 'capital-loss-penalty', castleId: 'capital-tower', completed: false }]
    });
    ctx.canStartMercenaryPurchase = () => false;
    const reinforceCommit = multiplayer.toggleCommit();
    finishSave();
    await reinforceCommit;
    assert(state.plans[1].some(order => order.pieceId === 'reinforcements' &&
        order.to[0] === 1 && order.to[1] === 2),
    'The host commits a bot plan to reinforce a threatened capital');
    ctx.getBotObservation = originalObservation;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 3;
    state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
    state.board[2][2] = { id: 'mission-stack', player: 2, type: 'n', contents: [
        { id: 'holding-unit', player: 2, type: 'n' },
        { id: 'moving-unit', player: 2, type: 'b' }
    ] };
    ctx.getBotObservation = player => ({
        ...originalObservation(player),
        missions: { missions: [
            { kind: 'hold-province', status: 'active', targetUnit: { id: 'holding-unit' }, province: 0 },
            { kind: 'hold-province', status: 'active', targetUnit: { id: 'moving-unit' }, province: 5 }
        ] }
    });
    ctx.canStartMercenaryPurchase = () => false;
    const missionSplitCommit = multiplayer.toggleCommit();
    finishSave();
    await missionSplitCommit;
    assert(state.committed[1] && state.plans[1].some(order => order.isUnmerge &&
        order.sourcePieceId === 'mission-stack' && order.unitIds.length === 1 &&
        order.unitIds[0] === 'moving-unit'),
    'The host validates moving one unit while another holds its mission province');
    ctx.getBotObservation = originalObservation;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 3;
    state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
    state.board[1][1] = { id: 'garrison', player: 2, type: 'r', contents: [
        { id: 'garrison-tower', player: 2, type: 'r', castleId: 'castle-id', gate: [0, 1] },
        { id: 'garrison-pawn', player: 2, type: 'p' },
        { id: 'departing-horse', player: 2, type: 'n' }
    ] };
    ctx.getBotObservation = player => ({
        ...originalObservation(player),
        missions: { missions: [
            { kind: 'hold-unit-group-castle', status: 'active',
                castleId: 'castle-id', targetTypes: ['p', 'n'] },
            { kind: 'hold-province', status: 'active',
                targetUnit: { id: 'departing-horse' }, province: 5 }
        ] }
    });
    ctx.canStartMercenaryPurchase = () => false;
    const garrisonCommit = multiplayer.toggleCommit();
    finishSave();
    await garrisonCommit;
    assert(state.committed[1] && state.plans[1].some(order => order.isUnmerge &&
        order.sourcePieceId === 'garrison' && order.unitIds.length === 1 &&
        order.unitIds[0] === 'departing-horse'),
    'The host validates moving an unneeded unit while retaining a mission garrison');
    ctx.getBotObservation = originalObservation;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round++;
    state.resourceTrades = [];
    state.board[0][0] = { id: 'bot-royal', player: 2, type: 'k', contents: [
        { id: 'bot-royal-unit', player: 2, type: 'k', resourceStockpile: { food: 1, wood: 5 } }
    ] };
    state.board[4][4] = { id: 'human-royal', player: 1, type: 'k', contents: [
        { id: 'human-royal-unit', player: 1, type: 'k', resourceStockpile: { food: 5 } }
    ] };
    ctx.refreshResourceTotals();
    const pair = ctx.getDiplomacyPair(0, 1);
    pair.status = 'allied';
    pair.changedRound = 1;
    ctx.getBotObservation = player => ({
        ...originalObservation(player),
        objectives: [{ kind: 'homewrecker', targetPlayer: 1, completed: false }],
        resources: [null, state.resources[1], null, null]
    });
    ctx.BotPlayers.plan = () => [];
    ctx.canStartMercenaryPurchase = () => false;
    const hostileCommit = multiplayer.toggleCommit();
    finishSave();
    await hostileCommit;
    assert(pair.status === 'war', 'A bot ends an alliance that blocks its Homewrecker objective');
    assert(state.resourceTrades.some(trade => trade.from === 1 && trade.to === 0 &&
        trade.give.wood === 1 && trade.receive.food === 1),
    'A bot can propose a trade when the recipient stockpile is hidden');
    ctx.getBotObservation = originalObservation;
    ctx.BotPlayers.plan = originalBotPlan;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 3;
    const satisfiedPair = ctx.getDiplomacyPair(0, 1);
    satisfiedPair.status = 'allied';
    satisfiedPair.changedRound = 1;
    ctx.getBotObservation = player => ({
        ...originalObservation(player),
        objectives: [],
        missions: { missions: [{ kind: 'attack-player', status: 'active',
            targetPlayer: 1, triggered: true }] }
    });
    ctx.BotPlayers.plan = () => [];
    ctx.canStartMercenaryPurchase = () => false;
    const satisfiedCommit = multiplayer.toggleCommit();
    finishSave();
    await satisfiedCommit;
    assert(satisfiedPair.status === 'allied',
        'A triggered attack mission does not make the host bot break an alliance');
    ctx.getBotObservation = originalObservation;
    ctx.BotPlayers.plan = originalBotPlan;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 3;
    state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
    state.board[1][1] = { id: 'human-visitor', player: 1, type: 'n', contents: [
        { id: 'human-visitor-unit', player: 1, type: 'n' }
    ] };
    const visitorPair = ctx.getDiplomacyPair(0, 1);
    visitorPair.status = 'allied';
    visitorPair.changedRound = 1;
    ctx.getBotObservation = player => ({
        ...originalObservation(player),
        objectives: [],
        missions: { missions: [{ kind: 'keep-enemies-out', status: 'active' }] },
        provinceOwners: [player, ...Array(15).fill(null)]
    });
    ctx.BotPlayers.plan = () => [];
    ctx.canStartMercenaryPurchase = () => false;
    const visitorCommit = multiplayer.toggleCommit();
    finishSave();
    await visitorCommit;
    assert(visitorPair.status === 'war',
        'The host lets a bot end an alliance with a visible visitor threatening its territory mission');
    ctx.getBotObservation = originalObservation;
    ctx.BotPlayers.plan = originalBotPlan;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 3;
    state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
    state.board[1][1] = { id: 'recovery-piece', player: 2, type: 'n',
        contents: [{ id: 'recovery-unit', player: 2, type: 'n' }] };
    ctx.BotPlayers.plan = () => [
        { pieceId: 'missing', from: [2, 2], to: [2, 3] },
        { pieceId: 'recovery-piece', from: [1, 1], to: [1, 2] }
    ];
    ctx.canStartMercenaryPurchase = () => false;
    const recoveryCommit = multiplayer.toggleCommit();
    finishSave();
    await recoveryCommit;
    assert(state.committed[1] && state.plans[1].length === 1 &&
        state.plans[1][0].pieceId === 'recovery-piece',
    'A bot discards an invalid order and commits the valid remainder');
    ctx.BotPlayers.plan = originalBotPlan;
    ctx.canStartMercenaryPurchase = originalCanStartMercenary;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();

    document.getElementById('mp-count').handlers.change({ target: { value: '3' } });
    rows = roster.children.slice(-4);
    rows[2].children[2].handlers.click();
    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    state.round = 3;
    state.eliminated = [false, false, false, true];
    state.committed = [false, false, false, false];
    state.mercenaryContracts = [];
    state.mercenaryAuction = null;
    state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
    for (let player = 1; player <= 3; player++) {
        state.board[player][player] = { id: `auction-player-${player}`, player, type: 'k', contents: [{
            id: `auction-king-${player}`, player, type: 'k',
            resourceStockpile: { gold: 20, food: 20, metal: 20, wood: 20, stone: 20, horse: 20 }
        }] };
    }
    ctx.refreshResourceTotals();
    const company = ctx.MERCENARY_COMPANIES.find(entry => entry.id === 'A');
    const expectedBid = Math.max(...[2, 3].map(player =>
        realBots.mercenaryBidLimit(ctx.getBotObservation(player), company)));
    await multiplayer.requestMercenaryAction('start', 'A');
    assert(state.mercenaryAuction?.responses.slice(0, 3).every(response => response === 'accepted'),
        'Both eligible bots answer a human mercenary invitation');
    now += 10000;
    scheduledTimeouts.filter(timeout => !timeout.cleared && timeout.delay === 10000).at(-1).callback();
    assert(state.mercenaryAuction?.stage === 'bidding' &&
        state.mercenaryAuction.extraGold === expectedBid &&
        state.mercenaryAuction.responses.slice(1, 3).includes('left'),
    'Competing bots bid and withdraw at their limit without waiting for another human action');
    const botOnlyVotes = [];
    ctx.decideAlliedSpoils = (player, id, action, target) => {
        botOnlyVotes.push([player, target]);
        state.pendingSpoils.choices[player] = target;
        if (state.pendingSpoils.participants.every(member =>
            state.pendingSpoils.choices[member] === target)) state.pendingSpoils = null;
        return true;
    };
    state.pendingSpoils = { id: 'bots-only-spoils', kind: 'castle', participants: [2, 3], choices: {} };
    multiplayer.syncAlliedState();
    assert(!state.pendingSpoils && botOnlyVotes.map(vote => vote.join(':')).join(',') === '2:2,3:3,3:2',
        'Bots resolve their own conflicting spoils votes without waiting for a human');
    ctx.decideAlliedSpoils = originalDecideSpoils;
    state.phase = 'GAME_OVER';
    multiplayer.onNewGameRequested();
    document.getElementById('mp-count').handlers.change({ target: { value: '2' } });

    multiplayer = new Function('ctx', `with (ctx) { ${source}\n return Multiplayer; }`)(ctx);
    ctx.Multiplayer = multiplayer;
    document.getElementById('btn-mp-create').handlers.click();
    await Promise.resolve();
    const originalGuest = new FakeConnection('original-guest');
    relay.handlers.connection(originalGuest);
    originalGuest.emit('data', { type: 'join', name: 'Original Guest' });
    state.retreating = [[], [], [], []];
    state.deadPieces = [[], [], [], []];
    document.getElementById('btn-mp-generate-map').handlers.click();
    document.getElementById('btn-mp-start').handlers.click();
    let availableProvinces = [7];
    ctx.getRebelJoinProvinces = () => availableProvinces;
    ctx.settleLatePlayer = (index, province) => {
        assert(province === 7, 'The joiner receives the available rebel province');
        state.activePlayers[index] = true;
        state.eliminated[index] = false;
        availableProvinces = [];
    };
    const lateGuest = new FakeConnection('late-guest');
    relay.handlers.connection(lateGuest);
    lateGuest.emit('data', { type: 'join', name: 'Late Guest' });
    assert(lateGuest.sent.at(-1).type === 'waiting' && !state.activePlayers[2],
        'A late player waits without receiving a game snapshot or entering the current round');
    const otherLateGuest = new FakeConnection('other-late-guest');
    relay.handlers.connection(otherLateGuest);
    otherLateGuest.emit('data', { type: 'join', name: 'Other Late Guest' });
    lateGuest.close();
    const lateReconnect = new FakeConnection('late-guest');
    relay.handlers.connection(lateReconnect);
    lateReconnect.emit('data', { type: 'join', name: 'Late Guest' });
    assert(lateReconnect.sent.at(-1).type === 'waiting', 'A waiting player can reconnect');
    state.eliminated[1] = true;
    state.phase = 'RESOLVING';
    multiplayer.beginNextRound();
    const joinedSync = lateReconnect.sent.find(message => message.type === 'sync');
    assert(joinedSync && joinedSync.you === 2 && joinedSync.game.activePlayers[2] &&
        joinedSync.roster[2].name === 'Late Guest' && joinedSync.count === 3,
        'The next planning phase activates and synchronizes the waiting player');
    assert(otherLateGuest.sent.some(message => message.type === 'reject' && message.reason.includes('No rebel')),
        'A queued player is rejected if the last rebel province is taken first');
    const noProvinceGuest = new FakeConnection('no-province');
    relay.handlers.connection(noProvinceGuest);
    noProvinceGuest.emit('data', { type: 'join', name: 'No Province' });
    assert(noProvinceGuest.sent.at(-1).type === 'reject',
        'New players cannot queue when no rebel province is available');
    availableProvinces = [7];
    const waitingAtEnd = new FakeConnection('waiting-at-end');
    relay.handlers.connection(waitingAtEnd);
    waitingAtEnd.emit('data', { type: 'join', name: 'Waiting At End' });
    state.phase = 'GAME_OVER';
    multiplayer.onGameOver();
    assert(waitingAtEnd.sent.at(-1).type === 'reject' && waitingAtEnd.sent.at(-1).reason.includes('ended'),
        'Waiting players are notified when the game ends');
    document.getElementById('resource-trade-modal').classList.remove('hidden');
    document.getElementById('resource-trade-request-modal').classList.remove('hidden');
    multiplayer.onNewGameRequested();
    assert(document.getElementById('resource-trade-modal').classList.contains('hidden') &&
        document.getElementById('resource-trade-request-modal').classList.contains('hidden'),
        'Returning to the lobby closes trade dialogs so they cannot block the map controls');
    assert(document.getElementById('game-room-code').classList.contains('hidden'),
        'Returning to the lobby hides the in-game room code');

    document.getElementById('mp-code').value = 'ABCDE';
    document.getElementById('btn-mp-join').handlers.click();
    await Promise.resolve();
    relay.connection.emit('data', { type: 'waiting', text: 'Waiting for the next planning phase.' });
    assert(document.getElementById('mp-status').innerText.includes('next planning phase'),
        'The joining client shows the waiting status');
    relay.connection.emit('data', { ...sync, started: false, game: null });
    const guestColorPicker = document.getElementById('mp-roster').children.slice(-4)[1].children.at(-1);
    assert(guestColorPicker.children.length === 16 &&
        document.getElementById('mp-roster').children.slice(-4)[0].children.length === 2,
        'Clients receive a picker only for their own lobby row');
    guestColorPicker.children[ctx.PLAYER_COLORS.indexOf(sync.colors[2])].handlers.click();
    assert(relay.connection.sent.at(-1).type === 'color' &&
        relay.connection.sent.at(-1).color === sync.colors[2],
        'The client picker sends its choice to the host');
    state.fogSight = 'small';
    state.horde[1] = false;
    state.victoryPoints = 1;
    state.defeatPoints = -1;
    relay.connection.emit('data', sync);
    assert(!document.getElementById('game-room-code').classList.contains('hidden') &&
        document.getElementById('game-room-code-value').innerText === sync.code,
        'Guests see the synchronized room code during the match');
    assert(ctx.PLAYERS.every((player, index) => player.color === sync.colors[index] &&
        playerColorProperties.get(`--p${player.id}-color`) === sync.colors[index]),
        'Client snapshots restore both player colors and rendered CSS colors');
    assert(state.victoryPoints === 31 && state.defeatPoints === -13,
        'Guests restore the host thresholds from the snapshot');
    assert(state.fogSight === 'large', 'A guest must restore the host-selected fog sight from a snapshot');
    assert(state.autoBattles, 'A guest restores the automatic battle setting from the host');
    relay.connection.emit('data', { type: 'battle', visible: true, candidates: '', result: 'Ready',
        countdown: 'Battle starts in 4s', color: '', rolls: '', target: null, cardOptions: [],
        progressId: 'client-battle', progressStage: 'start', startVisible: true,
        proceedVisible: false, readyPlayers: [0], requiredPlayers: [0, sync.you] });
    assert(document.getElementById('battle-countdown').innerText === 'Battle starts in 4s' &&
        !document.getElementById('battle-countdown').classList.contains('hidden') &&
        ctx.btnStartBattle.innerText === '▶ Start (1/2)' &&
        !ctx.btnStartBattle.classList.contains('hidden'),
        'Guests see the host countdown, readiness, and Start button');
    ctx.btnStartBattle.onclick();
    assert(relay.connection.sent.at(-1).type === 'battle-progress' &&
        relay.connection.sent.at(-1).progressId === 'client-battle' &&
        relay.connection.sent.at(-1).stage === 'start',
        'Guest Start clicks send a vote to the host');
    relay.connection.emit('data', { type: 'battle', visible: false, candidates: '', result: '',
        countdown: '', color: '', rolls: '', target: null, cardOptions: [] });
    assert(document.getElementById('battle-countdown').classList.contains('hidden'),
        'Closing a battle hides the guest countdown');
    assert(state.horde[1], 'Guests must restore horde status from a snapshot');
    relay.handlers.error({ type: 'network', message: 'Temporary interruption' });
    assert(relay.connection.open, 'A relay error can schedule reconnect while its connection is still open');
    const retry = scheduledTimeouts.filter(timeout => timeout.delay === 3000).at(-1);
    assert(retry && !retry.cleared, 'A joined guest schedules a retry after connection loss');
    retry.callback();
    await Promise.resolve();
    assert(!scheduledTimeouts.some(timeout => timeout.delay === 3000 && !timeout.cleared),
        'Replacing a disconnected relay must not schedule a competing retry');
    relay.connection.emit('data', sharedSync);
    assert(ctx.getPiecesAt(0, 0).length === 2 && state.pendingSpoils.id === 'shared-spoils' &&
        state.pendingSpoils.choices[1] === 2, 'Rejoining guests recover shared cells and in-progress votes');
    relay.connection.emit('data', mercenarySync);
    assert(state.mercenaryAuction.id === mercenaryAuctionId &&
        ctx.isMercenaryActionBlocked(2), 'Guest snapshots restore the global auction lock');
    assert(document.getElementById('planning-countdown').innerText === '0:10',
        'Rejoining restores the paused planning countdown using host time');
    now += 11000;
    ctx.PlanningTimer.refresh();
    assert(document.getElementById('planning-countdown').innerText === '0:10' && !ctx.PlanningTimer.expired(),
        'Guest planning remains paused even after the original deadline passes');
    await multiplayer.requestMercenaryAction('accept', null, mercenaryAuctionId);
    const mercenaryRequest = relay.connection.sent.at(-1);
    assert(mercenaryRequest.type === 'mercenary' && mercenaryRequest.auctionId === mercenaryAuctionId &&
        mercenaryRequest.gameId === 3 && mercenaryRequest.round === 3,
        'Guest mercenary decisions carry auction, match, and round identities');
    relay.connection.emit('data', mercenaryPendingSync);
    assert(!state.mercenaryAuction && state.mercenaryContracts[0].pendingPlacement &&
        ctx.isMercenaryActionBlocked(2) && !ctx.isMercenaryActionBlocked(1),
        'Rejoin restores mandatory winner-only merge selection without blocking the other players');
    assert(document.getElementById('planning-countdown').innerText === '0:10',
        'The settlement snapshot resumes planning with the preserved remaining time');
    state.plans[1] = [{ pieceId: 'obsolete-merge-order' }];
    relay.connection.emit('data', mercenaryPlacedSync);
    assert(!ctx.isMercenaryActionBlocked(2) && !state.plans[1].length &&
        state.board[4][0].contents.at(-1).mercenaryExpiresRound === 15,
        'Deployment snapshots remove stale local orders and preserve contract metadata');
    relay.connection.emit('data', sharedSync);
    const luckyReconnectSync = JSON.parse(JSON.stringify(sharedSync));
    luckyReconnectSync.game.luckyCards = [[], [{ id: 'rejoined-card', type: 'steal' }], [], []];
    luckyReconnectSync.game.objectiveIntel = [[], [{
        type: 'expose-ambition', target: 1, round: 1,
        objectives: [{ label: 'Restored report', points: 4, status: 'in progress' }]
    }], [], []];
    luckyReconnectSync.game.immobilizedUntilRound = [0, 2, 0, 0];
    state.plans[1] = [...guestPlan];
    relay.connection.emit('data', luckyReconnectSync);
    assert(state.objectiveIntel[1][0].objectives[0].label === 'Restored report' &&
        state.objectiveIntel[0].length === 0, 'Guests restore their private objective reports on rejoin');
    assert(state.luckyCards[1][0].id === 'rejoined-card' && state.immobilizedUntilRound[1] === 2 &&
        state.plans[1].length === 0, 'Rejoining restores private cards and immobilization without resurrecting movement');
    multiplayer.requestLuckyCard('rejoined-card', 'gold');
    const sentCard = relay.connection.sent.at(-1);
    assert(sentCard.type === 'lucky-card' && sentCard.cardId === 'rejoined-card' &&
        sentCard.target === 'gold' && sentCard.gameId === 1 && sentCard.round === 1,
        'Guest card requests carry the card identity, target, game, and round');
    multiplayer.requestBattleLuckyCard('rejoined-battle-card', 'battle-1');
    const sentBattleCard = relay.connection.sent.at(-1);
    assert(sentBattleCard.type === 'battle-card' && sentBattleCard.cardId === 'rejoined-battle-card' &&
        sentBattleCard.battleId === 'battle-1' && sentBattleCard.gameId === 1 &&
        sentBattleCard.round === 1, 'Guest battle cards carry card, battle, game, and round identity');
    relay.connection.emit('data', sharedSync);
    multiplayer.requestAlliedSpoils('shared-spoils', 'choose', 2);
    const guestSpoils = relay.connection.sent.at(-1);
    assert(guestSpoils.type === 'allied-spoils' && guestSpoils.gameId === 1 && guestSpoils.round === 1 &&
        guestSpoils.target === 2, 'Guest spoils decisions carry the current game and round');
    relay.connection.emit('data', diplomacySync);
    assert(ctx.getDiplomacyPair(0, 1).requestedBy === 1 && ctx.getDiplomacyPair(0, 1).changedRound === 1,
        'Clients restore pending requests and same-round locks on reconnect');
    await multiplayer.requestDiplomacy(0, 'decline');
    const diplomacyRequest = relay.connection.sent.at(-1);
    assert(diplomacyRequest.type === 'diplomacy' && diplomacyRequest.target === 0 &&
        diplomacyRequest.action === 'decline' && diplomacyRequest.gameId === 1 && diplomacyRequest.round === 1,
        'Guest diplomacy messages carry their target and current match/round identity');
    relay.connection.emit('data', tradeSync);
    assert(state.resourceTrades[0].id === tradeId && state.resourceTrades[0].receive.gold === 2,
        'Reconnect snapshots restore pending exchanges with their original identity and amounts');
    await multiplayer.requestResourceTrade(0, 'cancel', null, tradeId);
    const tradeRequest = relay.connection.sent.at(-1);
    assert(tradeRequest.type === 'resource-trade' && tradeRequest.target === 0 &&
        tradeRequest.action === 'cancel' && tradeRequest.id === tradeId &&
        tradeRequest.gameId === 1 && tradeRequest.round === 1,
        'Guest exchange messages carry proposal, match, and round identities');
    relay.connection.emit('data', diplomacySync);
    const releaseSync = JSON.parse(JSON.stringify(diplomacySync));
    releaseSync.game.phase = 'PLANNING';
    releaseSync.committed[releaseSync.you] = false;
    const freedUnit = { id: 'freed-on-alliance', player: 2, type: 'n' };
    releaseSync.game.retreating = [[], [{
        player: 2, released: true, battleSquare: [0, 0], reentryRound: 4, contents: [freedUnit]
    }], [], []];
    state.plans[1] = [
        { prisonerAction: 'execute', unitId: freedUnit.id },
        { isUnmerge: true, unitIds: [freedUnit.id] },
        { pieceId: 'emptied-stack', contents: [freedUnit] },
        { pieceId: 'unaffected-stack', contents: [{ id: 'still-here', player: 2, type: 'n' }] }
    ];
    relay.connection.emit('data', releaseSync);
    assert(state.plans[1].length === 1 && state.plans[1][0].pieceId === 'unaffected-stack',
        'Alliance releases must cancel conflicting private guest plans, not just host plans');
    state.selectedSquare = [1, 1];
    relay.connection.emit('data', releaseSync);
    assert(state.selectedSquare !== null, 'Repeated release snapshots must not keep clearing guest selections');
    const oldSnapshot = { ...sync, game: { ...sync.game } };
    delete oldSnapshot.game.fogSight;
    delete oldSnapshot.game.victoryPoints;
    delete oldSnapshot.game.defeatPoints;
    relay.connection.emit('data', oldSnapshot);
    assert(state.victoryPoints === 20 && state.defeatPoints === -20,
        'Older hosts without thresholds use their original score rules');
    assert(state.fogSight === 'medium', 'Older snapshots must retain the original Medium sight rules');
    relay.connection.emit('data', sync);
    assert(state.fogSight === 'large', 'Reconnecting guests must restore the host-selected fog sight');
    assert(state.executionCounts[0] === 3 && state.executionCounts[1] === 2,
        'Guests restore execution counts from the host snapshot');
    relay.connection.emit('data', agreementSync);
    assert(state.phase === 'STARTING_POSITION' && state.startingConfirmed[1] &&
        state.startingProvinces[1] === 5, 'Clients must restore authoritative agreement state');
    assert(state.startingProvinceCount === 2 && state.startingProvinceExtras[1][0] === 7,
        'Clients restore the configured count and extra starting provinces');
    multiplayer.requestStartingProvince(null);
    multiplayer.requestStartingConfirmation();
    const requests = relay.connection.sent.slice(-2);
    assert(requests[0].type === 'starting-province' && requests[0].province === null &&
        requests[1].type === 'starting-confirm' && requests.every(message => message.gameId === 3),
        'Client selection and confirmation requests must carry the current match identity');

    relay.connection.emit('data', routeSync);
    assert(state.movementPaths[1][0].steps.length === 2 &&
        state.plans[1][0].pathId === 'guest-piece',
        'Reconnect restores private future routes and their current queued action');
    const timedSync = JSON.parse(JSON.stringify(sync));
    timedSync.gameId = 4;
    timedSync.game.phase = 'PLANNING';
    timedSync.committed = [false, false, true, true];
    timedSync.game.planningTimeSeconds = 5;
    timedSync.hostNow = 5000;
    timedSync.game.planningDeadline = 10000;
    timedSync.myPlan = [{ pieceId: 'restored-draft', from: [0, 0], to: [0, 0] }];
    relay.connection.emit('data', timedSync);
    assert(!ctx.PlanningTimer.expired() && document.getElementById('planning-countdown').innerText.endsWith('0:05'),
        'Guest clocks use host time even with a different local clock');
    assert(state.plans[1][0].pieceId === 'restored-draft', 'Rejoining restores the latest host-received private draft');
    state.plans[1] = [{ pieceId: 'draft-marker' }];
    multiplayer.onBoardRendered();
    const draftMessage = relay.connection.sent.at(-1);
    assert(draftMessage.type === 'draft' && draftMessage.plan[0].pieceId === 'draft-marker',
        'Timed guests send private drafts to the host before committing');
    const sentCount = relay.connection.sent.length;
    multiplayer.onBoardRendered();
    assert(relay.connection.sent.length === sentCount, 'Unchanged drafts are not sent repeatedly');
    now += 1000;
    timedSync.hostNow += 1000;
    relay.connection.emit('data', timedSync);
    assert(state.plans[1][0].pieceId === 'draft-marker', 'Routine snapshots preserve unsent local editing');
    assert(document.getElementById('planning-countdown').innerText.endsWith('0:04'),
        'Repeated snapshots do not restart the deadline');
    now += 4000;
    ctx.PlanningTimer.refresh();
    await multiplayer.toggleCommit();
    assert(document.getElementById('planning-countdown').innerText.endsWith('0:00') && ctx.btnFinishPlan.disabled,
        'Guests cannot edit or unlock at expiry while waiting for the host snapshot');
    const seaSync = JSON.parse(JSON.stringify(timedSync));
    seaSync.gameId = 5;
    Object.assign(seaSync.game, { seaEnabled: true, seaShape: 'peninsula', planningTimeSeconds: 0 });
    const seaMap = ctx.getTerritoryMap(seaSync.game.boardSize, seaSync.game.mapSeed,
        seaSync.game.provinceDistribution, seaSync.game.provinceSizeVariety, true, 'peninsula');
    seaSync.game.seaBoard = Array(seaMap.cells.length - seaSync.game.boardSize ** 2).fill(null);
    seaSync.game.seaBoard[0] = { id: 'reconnected-boat', player: 2, type: 'p', contents: [
        { id: 'reconnected-pawn', player: 2, type: 'p',
            riverTransit: { phase: 'embarking', readyRound: 9 }, resourceStockpile: { gold: 99 } },
        { id: 'reconnected-prisoner', player: 1, type: 'n', prisonerOf: 2 }
    ] };
    seaSync.myPlan = [{ pieceId: 'reconnected-boat',
        from: [seaSync.game.boardSize, 0], to: [seaSync.game.boardSize, 0] }];
    seaSync.myPaths = [];
    relay.connection.emit('data', seaSync);
    assert(state.seaEnabled && state.seaShape === 'peninsula' &&
        state.seaBoard.length === seaSync.game.seaBoard.length,
        'Guest reconnect applies deterministic Sea settings and separate army storage');
    assert(state.seaBoard[0].contents[0].riverTransit.readyRound === 9 &&
        state.seaBoard[0].contents[1].prisonerOf === 2 &&
        state.seaBoard[0].contents[0].resourceStockpile === undefined,
        'Reconnect preserves boat transit and prisoners while stripping private unit resources');
    const invalidSeaSync = JSON.parse(JSON.stringify(seaSync));
    invalidSeaSync.game.seaShape = 'invalid';
    relay.connection.emit('data', invalidSeaSync);
    assert(state.seaShape === 'peninsula', 'Malformed Sea metadata cannot replace reconnect state');
    invalidSeaSync.game.seaShape = 'peninsula';
    invalidSeaSync.myPaths = [{ steps: [{
        from: [seaSync.game.boardSize, 99999], to: [0, 0]
    }] }];
    relay.connection.emit('data', invalidSeaSync);
    assert(state.movementPaths[1].length === 0, 'Nonexistent sea IDs in reconnect routes are rejected');
    const legacySync = JSON.parse(JSON.stringify(timedSync));
    legacySync.gameId = 6;
    delete legacySync.game.seaEnabled;
    delete legacySync.game.seaShape;
    delete legacySync.game.seaBoard;
    relay.connection.emit('data', legacySync);
    assert(!state.seaEnabled && state.seaBoard.length === 0,
        'Old hosts lacking Sea metadata migrate to land-only storage instead of inventing new sea');
    print('Multiplayer turn checks passed');
}

run().catch(error => {
    printerr(`${error}\n${error.stack || ''}`);
    imports.system.exit(1);
});
