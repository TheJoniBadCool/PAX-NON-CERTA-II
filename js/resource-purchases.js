const RESOURCE_PURCHASE_COSTS = {
    'pawn-spear': { food: 2, gold: 1, stone: 1 },
    'pawn-sword': { food: 2, gold: 1, metal: 1 },
    'pawn-archer': { food: 2, gold: 1, wood: 1 },
    horse: { horse: 2, metal: 1, gold: 1 },
    armour: { food: 1, metal: 2, wood: 2, gold: 1 },
    castle: { stone: 3, food: 1, wood: 2, gold: 1 },
    resource: { stone: 2, wood: 2, food: 2, gold: 1 },
    lucky: null
};
const PAWN_PURCHASE_OPTIONS = {
    'pawn-spear': { label: 'Spear Pawn', pawnWeapon: 'spear' },
    'pawn-sword': { label: 'Sword Pawn', pawnWeapon: 'sword' },
    'pawn-archer': { label: 'Archer Pawn', pawnWeapon: 'bow-and-arrow' }
};
const LUCKY_CARD_CATEGORIES = {
    military: {
        label: 'Military',
        cost: { gold: 2, metal: 1, horse: 1 },
        types: ['immobilize', 'bishop-invisibility', 'watchtower', 'force-march', 'prisoner-release',
            'rally-home', 'harass', 'ambush-ward', 'highground-ward', 'inspiring-speech']
    },
    intrigue: {
        label: 'Diplomacy / Intrigue',
        cost: { gold: 3, food: 1 },
        types: ['rebel-pawn', 'sabotage', 'expose-ambition', 'steal-mission-plans', 'spy-plans', 'intercept']
    },
    resources: {
        label: 'Resources / Upgrades',
        cost: { gold: 2, wood: 1, stone: 1 },
        types: ['steal', 'burglar', 'harvest', 'blacksmith-gift', 'builders-tax-cut']
    }
};
const SIEGE_COST = { food: 1, wood: 1 };
const CASTLE_SIEGE_TIMERS = [
    { attacker: 3, tower: 6 },
    { attacker: 4, tower: 8 },
    { attacker: 6, tower: 12 }
];
const LUCKY_CARD_TYPES = {
    steal: {
        label: 'General Taxes',
        icon: '<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="currentColor"><path d="M0 5h9l8 6 5 7-3 3-5-5 3 7-3 2-5-7-2 2-7-5Z"/><path d="M64 5h-9l-8 6-5 7 3 3 5-5-3 7 3 2 5-7 2 2 7-5Z"/><path d="M12 47c2-2 4-2 6 0l7 5h14l8-6c2-1 4-1 5 1s0 4-2 5l-10 8H23l-11-8c-2-2-2-4 0-5Z"/></g><g fill="#eab308" stroke="#854d0e" stroke-width="1.5" stroke-linejoin="round"><path d="M16 21l3 2 3-2-1 5c4 3 6 7 5 11-1 4-13 4-14 0-1-4 1-8 5-11Z"/><path d="M42 21l3 2 3-2-1 5c4 3 6 7 5 11-1 4-13 4-14 0-1-4 1-8 5-11Z"/></g><path d="M15 26h8m18 0h8" stroke="#854d0e" stroke-width="1.5"/></svg>',
        description: 'Choose a resource type. Steal all of it from every other player, including allies.'
    },
    burglar: {
        label: 'Resources Burglar',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 13c0-2 2-3 5-3s5 1 5 3l2 2-1 13H4L3 15Z" fill="currentColor"/><path d="M7 10 6 7l4 2m4 8-3 1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="21" cy="7" r="4" fill="currentColor"/><path d="M18 7h6l-1 2h-4Zm-1 5h7l3 9-4 1 1 8h-5l-2-7-3 7h-5l4-11-3-5Z" fill="currentColor"/><path d="m18 13-4 4-4-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        description: 'Choose another active player. Steal all of their resources, including from allies and retreating units.'
    },
    immobilize: {
        label: 'Stop Sign',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M10 2H22L30 10V22L22 30H10L2 22V10Z" fill="#dc2626" stroke="white"/><text x="16" y="19" text-anchor="middle" fill="white" font-size="9" font-weight="bold">STOP</text></svg>',
        description: 'Choose another player. Block movement, splits, transfers, retreat re-entry, and siege attacks this round and next. Defence is unaffected.'
    },
    'bishop-invisibility': {
        label: "Bishop's Veil",
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 25 12 16 29 7 12Z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><circle cx="16" cy="11" r="2" fill="currentColor"/><path d="m5 27 22-22" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>',
        description: "Choose one of your Bishops. Its whole stack is invisible to hostile players for six rounds; if the stack splits, only the Bishop's new stack stays hidden."
    },
    watchtower: {
        label: 'Watchtower',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 27h22M8 27V12h16v15M6 12l2-7h16l2 7ZM11 5v7m5-7v7m5-7v7M13 17h6v6h-6Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
        description: 'Place a hidden watchtower anywhere on the board. Reveals a 5x5 square area to you for 12 rounds.'
    },
    'force-march': {
        label: 'Force March',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 4h6v7c0 2 2 3 5 4l3 2v4H3v-4l4-3c-2-1-4-3-4-5V4Z M15 14h6v5c0 2 2 3 5 4l3 2v4H15v-4l4-3c-2-1-4-3-4-5v-3Z" fill="currentColor"/></svg>',
        description: 'Choose one of your Pawn- or prisoner-containing stacks to move this even-numbered round. One move only.'
    },
    harvest: {
        label: 'Good Harvest Season',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 28 16 6m-5 15-5-3m8-3-5-4m3 1 5-5m-2 12 5-3m-7-1 5-5" fill="none" stroke="#a16207" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 5a10 10 0 1 0 9 15A8 8 0 0 1 20 5Z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><path d="m22 5 3-2m-1 5 4-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
        description: 'Refill the food meter to full in every currently owned province.'
    },
    sabotage: {
        label: 'Sabotage Grain Storages',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 10c0-2 5-4 11-4s11 2 11 4v15c0 2-5 4-11 4S5 27 5 25Z" fill="#d6a84f" stroke="#854d0e" stroke-width="1.5"/><path d="M5 10c0 2 5 4 11 4s11-2 11-4M5 17c0 2 5 4 11 4s11-2 11-4M11 7l2 5m5-5-2 5m-3 9 2 6" fill="none" stroke="#854d0e" stroke-width="1.5"/><path d="m22 4 2-2 7 7-2 2Z" fill="#78716c" stroke="#44403c" stroke-width="1"/><path d="M23 4c-2-2 1-3 1-4 3 2 3 4 1 6" fill="#f97316" stroke="#c2410c" stroke-width="1"/></svg>',
        description: "Choose another active player's province. Reduce its food meter by 2; reaching 0 causes an immediate rebellion."
    },
    'rebel-pawn': {
        label: 'Incite Rebellion',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="7" r="4" fill="currentColor"/><path d="M11 13h10l2 12H9Zm-4 14h18v3H7Z" fill="currentColor"/></svg>',
        description: 'Choose any empty, non-mountain square except a Castle square. Place a Rebel Pawn there without changing province ownership or food.'
    },
    'prisoner-release': {
        label: 'Prisoner Release',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M10 14V9a6 6 0 0 1 11-3M22 18v5a6 6 0 0 1-11 3M5 16h9m4 0h9m-15-4 4 4-4 4m12-8-4 4 4 4" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        description: 'Randomly release one of your prisoners held by a hostile player. The unit returns through the normal 3-round retreat.'
    },
    'rally-home': {
        label: 'Rally Home',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 15 16 5l12 10v13h-9v-8h-6v8H4Z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><path d="M9 10V5h5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>',
        description: 'Choose one of your retreating armies. Set its return timer to 0; it attempts to re-enter after this round resolves. If no square is available, it waits under the normal retreat rules.'
    },
    'expose-ambition': {
        label: 'Expose Ambition',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M2 16s5-9 14-9 14 9 14 9-5 9-14 9S2 16 2 16Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="16" r="4" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
        description: 'Choose another active, non-eliminated player, including allies. Privately save a snapshot of one random main objective. Repeated uses may reveal the same objective.'
    },
    'steal-mission-plans': {
        label: 'Steal Mission Plans',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 3h18v26H7ZM11 9h10m-10 7h10m-10 7h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
        description: 'Choose another active, non-eliminated player, including allies. Privately save a snapshot of all their current temporary objectives, not completed history or future replacements.'
    },
    'spy-plans': {
        label: 'Spyglass',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="13" cy="13" r="8" fill="none" stroke="currentColor" stroke-width="3"/><path d="m19 19 9 9M9 13h8m-4-4v8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>',
        description: 'Online only. Choose another active player to secretly see their planning arrows live until they commit or the round resolves.'
    },
    intercept: {
        label: 'Intercept Messenger',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="7" width="26" height="19" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="m4 9 12 9L28 9M19 23l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        description: 'Secretly read new private messages to and from one other player this round and the next two rounds. Online games with at least three players only.'
    },
    harass: {
        label: 'Harass',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 16h17m-6-6 6 6-6 6M22 6h6v20h-6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        description: 'Choose a visible hostile player piece. One random non-prisoner, non-Tower unit retreats for three rounds and gains the normal Routed penalty.'
    },
    'blacksmith-gift': {
        label: 'Blacksmith Gift',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="m18 4 3 3-8 8-3-3Zm-8 9 9 9-4 4-9-9Zm-5 9 5 5m15-22 4 4-4 4-4-4Z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        description: 'Upgrade one eligible unit\'s armour by one level for free. Normal armour upgrade restrictions apply.'
    },
    'builders-tax-cut': {
        label: 'Builders Tax Cut',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 28h26M6 25V14l10-9 10 9v11M12 25v-7h8v7m-4-9V9m-4 4 4-4 4 4" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        description: 'Upgrade one eligible Castle by one level for free. Normal Castle upgrade restrictions apply.'
    },
    'ambush-ward': {
        label: 'Ambush Ward',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2 27 7v8c0 7-5 12-11 15C10 27 5 22 5 15V7Z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><path d="m10 16 4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        description: 'Before a battle roll, cancel hostile forest defenders’ +25% strength bonus for this battle. Forest concealment is unchanged.'
    },
    'highground-ward': {
        label: 'High Ground Ward',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="m3 26 9-16 5 8 4-6 8 14Z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><path d="M8 26h16m-11-8 3-5 3 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
        description: 'Before a battle roll, cancel hostile hill defenders’ +25% strength bonus for this battle.'
    },
    'inspiring-speech': {
        label: 'Inspiring Speech',
        icon: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 13h7l11-7v20l-11-7H4Zm7 6 3 9h5l-4-10M25 12l4-3m-4 11 4 3" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        description: 'Before a battle roll, give your side +10% moral battle bonus for this battle.'
    }
};

function getLuckyCardTypes(category = null) {
    return Object.keys(LUCKY_CARD_TYPES).filter(type =>
        (category === null || (typeof category === 'string' && Object.hasOwn(LUCKY_CARD_CATEGORIES, category) &&
            LUCKY_CARD_CATEGORIES[category].types.includes(type))) &&
        (type !== 'intercept' || gameState.activePlayers.filter(Boolean).length >= 3));
}

function getForceMarchToken(player, pieceId) {
    return gameState.forceMarch?.[player - 1]?.find(token => token.pieceId === pieceId);
}

function hasForceMarchAllowance(piece, plans = gameState.plans[piece.player - 1] || []) {
    if (!piece || piece.player !== gameState.turnIndex + 1 || !isPawnRestTurn()) return false;
    const token = getForceMarchToken(piece.player, piece.id);
    if (!token) return false;
    return !token.used || plans.some(plan => plan.forceMarch && plan.pieceId === piece.id);
}

function getBishopStackTargets(player) {
    if (!Number.isInteger(player) || player < 1 || player > PLAYERS.length ||
        !gameState.activePlayers[player - 1] || gameState.eliminated[player - 1]) return [];
    const targets = [];
    gameState.board.forEach((row, r) => row.forEach((square, c) => {
        getSquarePieces(square).forEach(piece => {
            if (piece.player !== player) return;
            getCombatContents(piece).filter(unit => getUnitType(unit) === 'b')
                .forEach(unit => targets.push({ piece, unit, row: r, column: c }));
        });
    }));
    return targets;
}

function pieceHasRestingUnits(piece, plans = gameState.plans[piece.player - 1] || []) {
    return getPlannedPieceContents(piece, plans)
        .some(unit => getUnitType(unit) === 'p' || isPrisoner(unit));
}

function getForceMarchTargets(player) {
    if (!isPawnRestTurn() || isPlayerImmobilized(player)) return [];
    const targets = [];
    gameState.board.forEach((row, r) => row.forEach((square, c) => {
        getSquarePieces(square).forEach(piece => {
            if (piece.player === player && piece.type !== 'r' && pieceHasRestingUnits(piece) &&
                !getForceMarchToken(player, piece.id) && !getSiegeAtSquare([r, c]) &&
                !getSiegeForAttacker(piece.id)) {
                targets.push({ piece, row: r, column: c });
            }
        });
    }));
    return targets;
}

function getRebelPawnTargets(player) {
    if (!Number.isInteger(player) || player < 1 || player > PLAYERS.length ||
        !gameState.activePlayers[player - 1] || gameState.eliminated[player - 1]) return [];
    const targets = [];
    gameState.board.forEach((row, r) => row.forEach((square, c) => {
        if (square || !isPassableSquare(r, c) || getPiecesAt(r, c).some(isTowerPiece)) return;
        const province = getProvinceIndex(r, c, gameState.boardSize);
        targets.push({ id: `${r}:${c}`, province, row: r, column: c });
    }));
    return targets;
}

function getBoardLuckyCardTargets(player, type) {
    if (type === 'rebel-pawn') return getRebelPawnTargets(player);
    if (type === 'bishop-invisibility') return getBishopStackTargets(player);
    if (type === 'force-march') return getForceMarchTargets(player);
    if (type === 'harass') return getHarassTargets(player);
    if (type === 'watchtower' || type === 'sabotage') {
        const owners = type === 'sabotage' ? getProvinceOwners(gameState.board) : null;
        const targets = [];
        gameState.board.forEach((row, r) => row.forEach((square, c) => {
            const province = getProvinceIndex(r, c, gameState.boardSize);
            const owner = owners?.[province];
            if (owners && (!owner || owner === player || !gameState.activePlayers[owner - 1] ||
                gameState.eliminated[owner - 1] || gameState.provinceFoodOwners[province] !== owner ||
                !Number.isInteger(gameState.provinceFood[province]) || gameState.provinceFood[province] < 1)) return;
            targets.push({ row: r, column: c, id: type === 'watchtower' ? `${r}:${c}` : province });
        }));
        return targets;
    }
    const action = type === 'builders-tax-cut' ? 'castle' :
        type === 'blacksmith-gift' ? 'armour' : null;
    return action ? getLuckyUpgradeTargets(player).filter(target => target.action === action) : [];
}

function getBoardLuckyCardPrompt(type) {
    const target = type === 'builders-tax-cut' ? 'Castle' :
        type === 'blacksmith-gift' ? 'Castle containing an eligible unit' :
        type === 'bishop-invisibility' ? 'stack containing a Bishop' :
        ['force-march', 'harass'].includes(type) ? 'piece or stack' :
        type === 'sabotage' ? 'province' : 'square';
    return `Choose a highlighted ${target} on the board. Click the card again or press Escape to cancel.`;
}

function getLuckyPlayerTargets(player, type) {
    if (type === 'intercept' && gameState.activePlayers.filter(Boolean).length < 3) return [];
    return PLAYERS.filter(other => other.id !== player && gameState.activePlayers[other.id - 1] &&
        (type === 'intercept' || !gameState.eliminated[other.id - 1]) &&
        (type !== 'spy-plans' || !gameState.committed[other.id - 1])).map(other => other.id);
}

function getPrisonerReleaseTargets(player) {
    if (!Number.isInteger(player) || player < 1 || player > PLAYERS.length) return [];
    const targets = [];
    const addPrisoners = (captor, contents, target) => {
        if (!Number.isInteger(captor) || captor < 1 || captor > PLAYERS.length ||
            arePlayersFriendly(captor, player)) return;
        getPieceContents({ player: captor, contents }).forEach(unit => {
            if (isPrisoner(unit) && unit.prisonerOf === captor &&
                (unit.originalPlayer ?? unit.player) === player) {
                targets.push({ ...target, captor, unit });
            }
        });
    };
    gameState.board.forEach((row, r) => row.forEach((square, c) =>
        getSquarePieces(square).forEach(piece =>
            addPrisoners(piece.player, getPieceContents(piece), { piece, square: [r, c] }))));
    (gameState.retreating || []).forEach((entries, index) => entries.forEach(entry =>
        addPrisoners(entry.player || index + 1, entry.contents || [],
            { retreatingEntry: entry, square: entry.battleSquare })));
    return targets;
}

function getRallyHomeTargets(player) {
    if (!Number.isInteger(player) || player < 1 || player > PLAYERS.length) return [];
    return (gameState.retreating[player - 1] || [])
        .filter(entry => entry.player === player && typeof entry.id === 'string' && entry.contents?.length)
        .map(entry => ({ entry }));
}

function getHarassTargets(player) {
    if (!Number.isInteger(player) || player < 1 || player > PLAYERS.length ||
        !gameState.activePlayers[player - 1] || gameState.eliminated[player - 1]) return [];
    const visibility = getFogVisibility(player);
    const targets = [];
    gameState.board.forEach((row, r) => row.forEach((square, c) => {
        getSquarePieces(square).forEach(piece => {
            if (piece.player < 1 || piece.player > PLAYERS.length || piece.player === player ||
                !gameState.activePlayers[piece.player - 1] || gameState.eliminated[piece.player - 1] ||
                arePlayersFriendly(player, piece.player)) return;
            const visible = getVisiblePieces(r, c, player, visibility)
                .find(candidate => candidate.id === piece.id);
            if (!visible) return;
            const eligibleUnitIds = getPieceContents(visible).filter(unit =>
                getUnitType(unit) !== 'r' && !isPrisoner(unit)).map(unit => unit.id);
            if (!eligibleUnitIds.length) return;
            targets.push({ piece, row: r, column: c, eligibleUnitIds });
        });
    }));
    return targets;
}

function markForceMarchPlan(piece, plan, plans = gameState.plans[piece.player - 1] || []) {
    if (!isPawnRestTurn() || !pieceHasRestingUnits(piece, plans)) return false;
    const token = getForceMarchToken(piece.player, piece.id);
    if (!token) return false;
    if (token.used && !plans.some(entry => entry.forceMarch && entry.pieceId === piece.id)) return false;
    token.used = true;
    plan.forceMarch = true;
    return true;
}

function spendForceMarchPlan(player, plan) {
    plan.filter(entry => entry.forceMarch).forEach(entry => {
        const token = getForceMarchToken(player, entry.pieceId);
        if (token) token.used = true;
    });
}

function renderLuckyCardBack(withPlus = false) {
    return `<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="6" y="2" width="21" height="28" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><text x="16" y="23" text-anchor="middle" fill="currentColor" font-size="23">?</text>${withPlus ? '<path d="M25 21v10m-5-5h10" stroke="currentColor" stroke-width="3"/>' : ''}</svg>`;
}

function canUseLuckyCards(player) {
    return Number.isInteger(player) && player >= 1 && player <= PLAYERS.length &&
        !isMercenaryActionBlocked(player) &&
        gameState.activePlayers[player - 1] && !gameState.eliminated[player - 1] &&
        ['PLANNING', 'COMMITTED'].includes(gameState.phase) && !gameState.committed[player - 1];
}

function cancelImmobilizedPlans(player) {
    gameState.plans[player - 1] = gameState.plans[player - 1]
        .filter(plan => plan.prisonerAction || plan.siegeCancel);
    if (gameState.turnIndex === player - 1) {
        gameState.selectedSquare = null;
        gameState.validMoves = [];
        gameState.selectedHeldPiece = null;
        gameState.pendingMerge = null;
        gameState.pendingTransfer = null;
        gameState.lockedPieceIds = new Set();
    }
}

function useLuckyCard(player, cardId, target) {
    if (!canUseLuckyCards(player)) return 'Lucky Cards can only be used during your unlocked planning turn.';
    const hand = gameState.luckyCards[player - 1];
    const card = hand.find(entry => entry.id === cardId);
    if (!card || !Object.hasOwn(LUCKY_CARD_TYPES, card.type)) return 'That Lucky Card is not in your hand.';
    if (['ambush-ward', 'highground-ward', 'inspiring-speech'].includes(card.type)) {
        return 'Play this card before an eligible battle roll.';
    }
    if (card.type === 'steal') {
        if (!RESOURCE_TYPES.some(resource => resource.key === target)) return 'Choose a valid resource type.';
        const holder = getResourceHolderForPlayer(player);
        if (!holder) return 'You need a capital Tower, King, or Queen to receive stolen resources.';
        let total = 0;
        getResourceBearingUnits().forEach(({ unit, piece }) => {
            if (piece.player === player || piece.player < 1 || piece.player > PLAYERS.length) return;
            const store = getUnitResourceStore(unit);
            const amount = Math.max(0, Number(store?.[target]) || 0);
            if (!amount) return;
            total += amount;
            store[target] = 0;
        });
        const store = getUnitResourceStore(holder, true);
        store[target] = (Number(store[target]) || 0) + total;
        refreshResourceTotals();
        const resource = RESOURCE_TYPES.find(entry => entry.key === target);
        logAction(`Player ${player} used General Taxes and stole ${total} ${resource.label} from all other players.`);
    } else if (card.type === 'burglar') {
        if (!Number.isInteger(target) || target < 1 || target > PLAYERS.length || target === player ||
            !gameState.activePlayers[target - 1] || gameState.eliminated[target - 1]) {
            return 'Choose another active, non-eliminated player.';
        }
        const holder = getResourceHolderForPlayer(player);
        if (!holder) return 'You need a capital Tower, King, or Queen to receive stolen resources.';
        const received = Object.fromEntries(RESOURCE_TYPES.map(({ key }) => [key, 0]));
        getResourceBearingUnits(target).forEach(({ unit }) => {
            const store = getUnitResourceStore(unit);
            if (!store) return;
            RESOURCE_TYPES.forEach(({ key }) => {
                const amount = Math.max(0, Number(store[key]) || 0);
                if (!amount) return;
                received[key] += amount;
                store[key] = 0;
            });
        });
        const store = getUnitResourceStore(holder, true);
        RESOURCE_TYPES.forEach(({ key }) => {
            store[key] = (Number(store[key]) || 0) + received[key];
        });
        refreshResourceTotals();
        logAction(`Player ${player} used Resources Burglar and stole all resources from Player ${target}.`);
    } else if (card.type === 'spy-plans') {
        if (!Number.isInteger(target) || target < 1 || target > PLAYERS.length || target === player ||
            !gameState.activePlayers[target - 1] || gameState.eliminated[target - 1]) {
            return 'Choose another active, non-eliminated player.';
        }
        if (!['PLANNING', 'COMMITTED'].includes(gameState.phase) ||
            gameState.committed[target - 1]) {
            return 'That player has already committed their plans.';
        }
        gameState.planningIntel[player - 1].push({ target, round: gameState.round });
        if (gameState.turnIndex + 1 === player) {
            gameState.intelPlans.push({
                target,
                plan: (gameState.plans[target - 1] || []).map(move => ({
                    pieceId: move.pieceId, pathId: move.pathId,
                    from: move.from, to: move.to, player: target
                })),
                paths: gameState.movementPaths[target - 1] || []
            });
        }
        logAction(`Player ${player} used Spyglass on Player ${target}.`);
    } else if (card.type === 'expose-ambition' || card.type === 'steal-mission-plans') {
        if (!Number.isInteger(target) || target < 1 || target > PLAYERS.length || target === player ||
            !gameState.activePlayers[target - 1] || gameState.eliminated[target - 1]) {
            return 'Choose another active, non-eliminated player.';
        }
        const main = card.type === 'expose-ambition';
        const available = main ? gameState.objectives[target - 1] :
            gameState.missionBatches[target - 1]?.missions || [];
        if (!available.length) {
            return main ? 'That player has no main objectives to reveal.' :
                'That player has no current temporary objectives to reveal.';
        }
        const selected = main ? [available[Math.floor(Math.random() * available.length)]] : available;
        gameState.objectiveIntel[player - 1].push({
            type: card.type, target, round: gameState.round,
            objectives: selected.map(objective => ({
                label: main ? getObjectiveLabel(objective, target) : getMissionLabel(objective),
                points: objective.points,
                status: main ? (objective.completed ? 'completed' : 'not completed') : objective.status
            }))
        });
        logAction(`Player ${player} used ${LUCKY_CARD_TYPES[card.type].label} on Player ${target}.`);
    } else if (card.type === 'intercept') {
        if (gameState.activePlayers.filter(Boolean).length < 3) {
            return 'Intercept Messenger requires at least three players.';
        }
        if (!Number.isInteger(target) || target < 1 || target > PLAYERS.length || target === player ||
            !gameState.activePlayers[target - 1]) {
            return 'Choose another player in the match.';
        }
    } else if (card.type === 'immobilize') {
        if (!Number.isInteger(target) || target < 1 || target > PLAYERS.length || target === player ||
            !gameState.activePlayers[target - 1] || gameState.eliminated[target - 1]) {
            return 'Choose another active, non-eliminated player.';
        }
        gameState.immobilizedUntilRound[target - 1] = Math.max(
            gameState.immobilizedUntilRound[target - 1], gameState.round + 1);
        cancelImmobilizedPlans(target);
        logAction(`Player ${player} used Stop Sign: Player ${target} is immobilized through round ${gameState.immobilizedUntilRound[target - 1]}. Queued movement and siege attacks were cancelled.`);
    } else if (card.type === 'bishop-invisibility') {
        const selected = typeof target === 'string'
            ? getBishopStackTargets(player).find(({ unit }) => unit.id === target)
            : null;
        if (!selected) return 'Choose one of your Bishops in a board stack.';
        selected.piece.contents = getPieceContents(selected.piece).map(unit =>
            unit.id === selected.unit.id
                ? { ...unit, invisibleUntilRound: gameState.round + 5 }
                : unit);
        logAction(`Player ${player} used Bishop's Veil.`);
    } else if (card.type === 'watchtower') {
        const match = typeof target === 'string' && /^(0|[1-9][0-9]*):(0|[1-9][0-9]*)$/.exec(target);
        const row = match ? Number(match[1]) : -1;
        const column = match ? Number(match[2]) : -1;
        if (row < 0 || column < 0 || row >= gameState.boardSize || column >= gameState.boardSize) {
            return 'Choose a square on the board for the Watchtower.';
        }
        gameState.watchtowers = (gameState.watchtowers || [])
            .filter(watchtower => watchtower.untilRound >= gameState.round);
        gameState.watchtowers.push({
            player, row, column, untilRound: gameState.round + 11
        });
        logAction(`Player ${player} used Watchtower.`);
    } else if (card.type === 'harvest') {
        reconcileProvinceFood();
        let refilled = 0;
        gameState.provinceFoodOwners.forEach((owner, province) => {
            if (owner !== player || gameState.provinceFood[province] >= PROVINCE_FOOD_MAX) return;
            gameState.provinceFood[province] = PROVINCE_FOOD_MAX;
            refilled++;
        });
        logAction(`Player ${player} used Good Harvest Season and refilled the food meters in ${refilled} provinces.`);
    } else if (card.type === 'sabotage') {
        const owner = Number.isInteger(target) && target >= 0 && target < 16
            ? getProvinceOwners(gameState.board)[target] : null;
        if (!owner || owner === player || !gameState.activePlayers[owner - 1] ||
            gameState.eliminated[owner - 1] || gameState.provinceFoodOwners[target] !== owner ||
            !Number.isInteger(gameState.provinceFood[target]) || gameState.provinceFood[target] < 1) {
            return "Choose another active player's owned province with a food meter.";
        }
        gameState.provinceFood[target] = Math.max(0, gameState.provinceFood[target] - 2);
        logAction(`Player ${player} used Sabotage Grain Storages on Player ${owner}'s Province ${target + 1}; food is now ${gameState.provinceFood[target]}.`);
        if (gameState.provinceFood[target] === 0) {
            rebelProvince(target, owner, gameState.round);
            reconcileProvinceFood();
            syncSieges();
            reconcileCapitals();
            refreshResourceTotals();
        }
    } else if (card.type === 'rebel-pawn') {
        const validTarget = typeof target === 'string' &&
            /^(?:0|[1-9][0-9]*):(?:0|[1-9][0-9]*)$/.test(target);
        const selected = validTarget
            ? getRebelPawnTargets(player).find(entry => entry.id === target)
            : null;
        if (!selected) {
            return 'Choose an empty, non-mountain square other than a Castle square.';
        }
        const id = `lucky_rebel_${card.id}`;
        const pawn = createUnit(REBEL_PLAYER_ID, 'p', `${id}::pawn`, 'Rebel Pawn');
        gameState.board[selected.row][selected.column] = {
            id, player: REBEL_PLAYER_ID, type: 'p', contents: [pawn]
        };
        logAction(`Player ${player} used Incite Rebellion at ${coordsToNotation(selected.row, selected.column)} in Province ${selected.province + 1}.`);
    } else if (card.type === 'prisoner-release') {
        const targets = getPrisonerReleaseTargets(player);
        if (!targets.length) return 'You have no prisoners held by a hostile player.';
        const selected = targets[Math.floor(Math.random() * targets.length)];
        const unit = selected.unit;
        if (selected.retreatingEntry) {
            selected.retreatingEntry.contents = selected.retreatingEntry.contents
                .filter(entry => entry.id !== unit.id);
            if (!selected.retreatingEntry.contents.length) {
                const captorRetreats = gameState.retreating[selected.captor - 1];
                gameState.retreating[selected.captor - 1] = captorRetreats
                    .filter(entry => entry !== selected.retreatingEntry);
            }
        } else {
            const contents = getPieceContents(selected.piece).filter(entry => entry.id !== unit.id);
            if (contents.length) {
                selected.piece.contents = contents;
                selected.piece.type = getMergedPieceType(contents);
            } else {
                removePieceAt(...selected.square, selected.piece.id);
            }
        }
        cancelReleasedPrisonerPlans(new Set([unit.id]));
        if (typeof recordMissionPrisonerRelease === 'function') {
            recordMissionPrisonerRelease(player, unit);
        }
        queueRetreat(player, [restorePrisoner(unit)], selected.square, true);
        logAction(`Player ${player} used Prisoner Release and freed ${escapeHtml(getUnitName(unit))} from Player ${selected.captor}; the unit will re-enter after three rounds.`);
    } else if (card.type === 'rally-home') {
        const selected = getRallyHomeTargets(player).find(({ entry }) => entry.id === target)?.entry;
        if (!selected) return 'Choose one of your retreating armies.';
        selected.reentryRound = gameState.round;
        logAction(`Player ${player} used Rally Home; the selected retreating army will attempt to re-enter after this round resolves.`);
    } else if (card.type === 'harass') {
        const selected = getHarassTargets(player).find(({ piece }) => piece.id === target);
        if (!selected) return 'Choose a visible piece belonging to a hostile, active player with an eligible unit.';
        const contents = getPieceContents(selected.piece);
        const eligible = contents.filter(unit => selected.eligibleUnitIds.includes(unit.id));
        if (!eligible.length) return 'That piece no longer has an eligible unit.';
        const unit = eligible[Math.floor(Math.random() * eligible.length)];
        const source = selected.piece;
        const siege = getSiegeForAttacker(source.id);
        cancelPieceMovementPaths(source, source.player);
        cancelReleasedPrisonerPlans(new Set([unit.id]));
        source.contents = contents.filter(entry => entry.id !== unit.id);
        if (source.contents.length) source.type = getMergedPieceType(source.contents);
        else removePieceAt(selected.row, selected.column, source.id);
        if (siege && getUnitType(unit) === 'p') {
            siege.attackers = siege.attackers.filter(attacker => attacker.pieceId !== source.id);
        }
        syncSieges();
        queueRetreat(source.player, [unit], [selected.row, selected.column]);
        logAction(`Player ${player} used Harrass against Player ${source.player}; one unit entered a three-round retreat.`);
    } else if (['blacksmith-gift', 'builders-tax-cut'].includes(card.type)) {
        const match = typeof target === 'string' && /^(castle|armour):(.+)$/.exec(target);
        const requiredAction = card.type === 'blacksmith-gift' ? 'armour'
            : 'castle';
        if (!match || match[1] !== requiredAction ||
            !getPurchaseConditions(player, match[1], match[2]).every(condition => condition.eligible)) {
            return card.type === 'blacksmith-gift' ? 'Choose an eligible unit armour upgrade.'
                : 'Choose an eligible Castle upgrade.';
        }
        applyPurchasedUpgrade(player, match[1], match[2]);
        logAction(`Player ${player} used ${LUCKY_CARD_TYPES[card.type].label}.`);
    } else {
        if (!isPawnRestTurn()) return 'Force March can only be used during an even-numbered round.';
        if (isPlayerImmobilized(player)) return 'Force March cannot be used while you are immobilized.';
        let targetPiece = null;
        let targetSquare = null;
        gameState.board.some((row, r) => row.some((square, c) =>
            getSquarePieces(square).some(piece => {
                if (piece.id !== target || piece.player !== player) return false;
                targetPiece = piece;
                targetSquare = [r, c];
                return true;
            })));
        if (!targetPiece || targetPiece.type === 'r' || !pieceHasRestingUnits(targetPiece) ||
            getForceMarchToken(player, targetPiece.id) || getSiegeForAttacker(targetPiece.id)) {
            return 'Choose one of your eligible Pawn- or prisoner-containing stacks.';
        }
        if (!targetSquare || getSiegeAtSquare(targetSquare)) {
            return 'That stack cannot leave its current square.';
        }
        gameState.forceMarch[player - 1].push({ pieceId: targetPiece.id, used: false });
        logAction(`Player ${player} used Force March for ${getPieceLabel(targetPiece.type)} at ${coordsToNotation(...targetSquare)}.`);
    }
    hand.splice(hand.indexOf(card), 1);
    return null;
}

function useBattleLuckyCard(player, cardId, battleId) {
    const pending = gameState.pendingBattle;
    if (gameState.phase !== 'RESOLVING' || !pending || pending.id !== battleId || pending.started) {
        return 'That battle is no longer waiting for a Lucky Card.';
    }
    const hand = gameState.luckyCards[player - 1];
    const card = hand?.find(entry => entry.id === cardId);
    if (!card || !['ambush-ward', 'highground-ward', 'inspiring-speech'].includes(card.type)) {
        return 'That battle Lucky Card is not in your hand.';
    }
    const options = getBattleLuckyCardOptions(pending.group);
    if (!options.some(option => option.player === player && option.cardType === card.type)) {
        return card.type === 'inspiring-speech'
            ? 'Your side cannot use that card in this battle.'
            : 'That card cannot cancel a terrain bonus in this battle.';
    }
    if (card.type === 'inspiring-speech') {
        const side = pending.group.candidates.find(candidate =>
            getBattleCandidatePlayers(candidate).includes(player) && hasBattleCombatant(candidate));
        if (!side) return 'Your side cannot use that card in this battle.';
        side.moralBonus = (Number(side.moralBonus) || 0) + 0.10;
        hand.splice(hand.indexOf(card), 1);
        logAction(`Player ${player} used Inspiring Speech; their side gained +10% moral for this battle.`);
        renderBattleCandidates(pending.group);
        renderBattleLuckyCards(pending.group, pending.id);
        return null;
    }
    const hostileBonuses = pending.group.candidates.filter(candidate =>
        (candidate.terrainBonus || 0) > 0 &&
        getBattleCandidatePlayers(candidate).some(defender => !arePlayersFriendly(player, defender)) &&
        hasBattleCombatant(candidate)
    );
    if (!hostileBonuses.length) return 'No hostile terrain bonus remains to cancel.';
    hostileBonuses.forEach(candidate => { candidate.terrainBonus = 0; });
    hand.splice(hand.indexOf(card), 1);
    const label = LUCKY_CARD_TYPES[card.type].label;
    logAction(`Player ${player} used ${label}; hostile terrain defence was cancelled for this battle.`);
    renderBattleCandidates(pending.group);
    renderBattleLuckyCards(pending.group, pending.id);
    return null;
}

function getPlayerUnitCount(player, type) {
    let count = 0;
    const countUnits = units => units.filter(unit =>
        (unit.originalPlayer ?? unit.player) === player && getUnitType(unit) === type && !isMercenary(unit)).length;
    gameState.board.forEach(row => row.forEach(square => getSquarePieces(square).forEach(piece => {
        count += countUnits(getPieceContents(piece));
    })));
    (gameState.retreating?.[player - 1] || []).forEach(entry => {
        count += countUnits(entry.contents || []);
    });
    count += countUnits(gameState.pendingCapture?.contents || []);
    return count;
}

function hasPlayerResources(player, cost) {
    if (player < 1 || player > PLAYERS.length) return false;
    const stockpile = gameState.resources?.[player - 1];
    return Boolean(stockpile && Object.entries(cost).every(([resource, amount]) =>
        (Number(stockpile[resource]) || 0) >= amount));
}

function getResourceSpending(player, cost) {
    if (!hasPlayerResources(player, cost)) return null;
    const holders = getResourceBearingUnits(player);
    const spending = [];
    for (const [resource, amount] of Object.entries(cost)) {
        let remaining = amount;
        for (const { unit } of holders) {
            const store = getUnitResourceStore(unit);
            const available = Math.max(0, Math.floor(Number(store?.[resource]) || 0));
            const spent = Math.min(available, remaining);
            if (spent) spending.push({ store, resource, amount: spent });
            remaining -= spent;
            if (!remaining) break;
        }
        if (remaining) return null;
    }
    return spending;
}

function spendPlayerResources(player, cost) {
    const spending = getResourceSpending(player, cost);
    if (!spending) return false;
    spending.forEach(({ store, resource, amount }) => { store[resource] -= amount; });
    refreshResourceTotals();
    return true;
}

function getRecruitingCastle(province, player) {
    if (!Number.isInteger(province) || province < 0 || province >= 16 ||
        getProvinceOwners(gameState.board)[province] !== player ||
        gameState.provinceRecruitmentUsed?.[province]) return null;
    for (let row = 0; row < gameState.boardSize; row++) {
        for (let column = 0; column < gameState.boardSize; column++) {
            if (getProvinceIndex(row, column, gameState.boardSize) !== province) continue;
            const castle = getPiecesAt(row, column).find(piece =>
                piece.player === player && isTowerPiece(piece));
            if (castle) return { castle, row, column };
        }
    }
    return null;
}

function getRecruitmentTarget(player, targetId) {
    if (typeof targetId === 'string' && targetId.startsWith('castle:')) {
        const target = findOwnedUnit(player, targetId.slice(7), true);
        if (!target || getUnitType(target.unit) !== 'r') return null;
        const province = getProvinceIndex(target.row, target.column, gameState.boardSize);
        return { ...target, castle: target.piece, province };
    }
    if (targetId === null || targetId === '') return null;
    const province = Number(targetId);
    const target = getRecruitingCastle(province, player);
    return target ? { ...target, province } : null;
}

function findOwnedUnit(player, unitId, needsCastle = false) {
    for (let row = 0; row < gameState.boardSize; row++) {
        for (let column = 0; column < gameState.boardSize; column++) {
            const piece = getPiecesAt(row, column).find(candidate =>
                candidate.player === player &&
                (!needsCastle || isTowerPiece(candidate)) &&
                getPieceContents(candidate).some(unit =>
                    unit.id === unitId && !isPrisoner(unit)));
            if (!piece) continue;
            const unit = getPieceContents(piece).find(candidate => candidate.id === unitId);
            return { piece, unit, row, column };
        }
    }
    return null;
}

function getCastleUpgradeTarget(player, unitId) {
    const target = findOwnedUnit(player, unitId);
    return target && getUnitType(target.unit) === 'r' &&
        getProvinceOwners(gameState.board)[getProvinceIndex(target.row, target.column, gameState.boardSize)] === player &&
        Math.floor(Number(target.unit.castleUpgradeLevel) || 0) < 2
        ? target
        : null;
}

function getResourceUpgradeTarget(targetId) {
    if (typeof targetId !== 'string' || !/^(?:[0-9]|1[0-5]):(?:0|[1-9][0-9]*)$/.test(targetId)) return null;
    const [province, index] = targetId.split(':').map(Number);
    if (!Number.isSafeInteger(index)) return null;
    const resource = getProvinceResources(gameState.provinceResources, province)[index];
    return resource ? { province, resource } : null;
}

function getNextRecruitmentIdentity(player, type) {
    const names = new Set();
    const addNames = units => units.forEach(unit => {
        if (unit.name) names.add(unit.name);
    });
    gameState.board.forEach(row => row.forEach(square => getSquarePieces(square).forEach(piece =>
        addNames(getPieceContents(piece)))));
    (gameState.retreating || []).flat().forEach(entry => addNames(entry.contents || []));
    (gameState.deadPieces || []).flat().forEach(unit => names.add(unit.name));
    addNames(gameState.pendingCapture?.contents || []);
    let sequence = Math.max(1, Number(gameState.nextUnitSequence[player - 1]) || 1);
    let name = `${PLAYER_CODES[player - 1]}${type}${sequence}`;
    while (names.has(name)) {
        sequence++;
        name = `${PLAYER_CODES[player - 1]}${type}${sequence}`;
    }
    gameState.nextUnitSequence[player - 1] = sequence + 1;
    return { name, sequence };
}

function canPurchaseResourceAction(player, action, targetId = null, options = {}) {
    if (!Object.hasOwn(RESOURCE_PURCHASE_COSTS, action)) return false;
    const cost = getResourcePurchaseCost(action, targetId);
    if (!cost) return false;
    return getPurchaseConditions(player, action, targetId, options).every(condition => condition.eligible) &&
        hasPlayerResources(player, cost);
}

function getResourcePurchaseCost(action, targetId = null) {
    if (!Object.hasOwn(RESOURCE_PURCHASE_COSTS, action)) return null;
    if (action !== 'lucky') return RESOURCE_PURCHASE_COSTS[action];
    return typeof targetId === 'string' && Object.hasOwn(LUCKY_CARD_CATEGORIES, targetId)
        ? LUCKY_CARD_CATEGORIES[targetId].cost : null;
}

function getPurchaseConditions(player, action, targetId = null, options = {}) {
    const conditions = [];
    const add = (label, eligible) => conditions.push({ label, eligible: Boolean(eligible) });
    const validPlayer = player >= 1 && player <= PLAYERS.length && gameState.activePlayers[player - 1] &&
        !gameState.eliminated[player - 1];
    add('Active player', validPlayer);
    if (!options.ignoreTurn) {
        add('Planning', ['PLANNING', 'COMMITTED'].includes(gameState.phase));
        add('No auction or pending mercenary placement', !isMercenaryActionBlocked(player));
        add('Plan unlocked', !gameState.committed[player - 1]);
    }
    if (!validPlayer) return conditions;
    if (Object.hasOwn(PAWN_PURCHASE_OPTIONS, action) || action === 'horse') {
        const isPawn = Object.hasOwn(PAWN_PURCHASE_OPTIONS, action);
        const type = isPawn ? 'p' : 'n';
        const maximum = isPawn ? 6 : 3;
        const target = getRecruitmentTarget(player, targetId);
        add('Unit limit', getPlayerUnitCount(player, type) < maximum);
        add('Owned Castle', target);
        if (target) {
            add('Owned province', getProvinceOwners(gameState.board)[target.province] === player);
            add('Province not used for recruitment', !gameState.provinceRecruitmentUsed?.[target.province]);
        }
    } else if (action === 'armour') {
        const target = targetId === null ? null : findOwnedUnit(player, targetId, true);
        add('Unit in owned Castle', target && getUnitType(target.unit) !== 'r');
        add('Unarmoured', target && Math.floor(Number(target.unit.armour) || 0) === 0);
        add('Not a mercenary', target && !isMercenary(target.unit));
    } else if (action === 'castle') {
        const target = targetId === null ? null : findOwnedUnit(player, targetId, true);
        add('Owned Castle', target && getUnitType(target.unit) === 'r');
        if (target) {
            add('Owned province', getProvinceOwners(gameState.board)[getProvinceIndex(target.row, target.column, gameState.boardSize)] === player);
            add('Castle level below 2', Math.floor(Number(target.unit.castleUpgradeLevel) || 0) < 2);
        }
    } else if (action === 'resource') {
        const target = getResourceUpgradeTarget(targetId);
        add('Resource site', target);
        add('Owned province', target && getProvinceOwners(gameState.board)[target.province] === player);
        add('Production below 2', target && !target.resource.productionUpgraded);
    } else if (action === 'lucky') {
        add('Valid card category', typeof targetId === 'string' && Object.hasOwn(LUCKY_CARD_CATEGORIES, targetId) &&
            getLuckyCardTypes(targetId).length > 0);
    }
    return conditions;
}

function applyCastleUpgrade(target) {
    const previousLevel = Math.max(0, Math.min(2,
        Math.floor(Number(target.unit.castleUpgradeLevel) || 0)));
    const nextLevel = previousLevel + 1;
    target.unit.castleUpgradeLevel = nextLevel;
    const timerIncrease = CASTLE_SIEGE_TIMERS[nextLevel].tower -
        CASTLE_SIEGE_TIMERS[previousLevel].tower;
    const assaultIncrease = CASTLE_SIEGE_TIMERS[nextLevel].attacker -
        CASTLE_SIEGE_TIMERS[previousLevel].attacker;
    gameState.sieges.forEach(siege => {
        if (siege.towerSquare[0] !== target.row || siege.towerSquare[1] !== target.column) return;
        siege.towerTimer += timerIncrease;
        siege.attackers.forEach(attacker => { attacker.timer += assaultIncrease; });
    });
}

function recordBuilderUpgrade(player, category, id) {
    const progress = gameState.builderProgress?.[player - 1];
    if (!progress || !['castles', 'resources'].includes(category) || id === null || id === undefined) return;
    if (!progress[category].includes(id)) progress[category].push(id);
}

function getLuckyUpgradeTargets(player) {
    const targets = [];
    gameState.board.forEach((row, r) => row.forEach((square, c) =>
        getSquarePieces(square).filter(piece => piece.player === player && isTowerPiece(piece))
            .forEach(piece => getPieceContents(piece).filter(unit => !isPrisoner(unit)).forEach(unit => {
                const action = getUnitType(unit) === 'r' ? 'castle' : 'armour';
                if (getPurchaseConditions(player, action, unit.id).every(condition => condition.eligible)) {
                    targets.push({ action, unit, row: r, column: c });
                }
            }))));
    return targets;
}

function applyPurchasedUpgrade(player, action, targetId) {
    if (action === 'armour') {
        const { unit } = findOwnedUnit(player, targetId, true);
        unit.armour = 1;
        logAction(`🛡️ <b>${getUnitName(unit)}</b> armour upgraded to 1.`);
    } else {
        const target = getCastleUpgradeTarget(player, targetId);
        applyCastleUpgrade(target);
        recordBuilderUpgrade(player, 'castles', target.unit.castleId || target.unit.id);
        logAction(`🏰 Castle upgraded to level ${target.unit.castleUpgradeLevel}.`);
    }
}

function purchaseResourceAction(player, action, targetId = null, options = {}) {
    if (!canPurchaseResourceAction(player, action, targetId, options)) return false;
    const cost = getResourcePurchaseCost(action, targetId);
    if (!spendPlayerResources(player, cost)) return false;
    if (Object.hasOwn(PAWN_PURCHASE_OPTIONS, action) || action === 'horse') {
        const { castle, province } = getRecruitmentTarget(player, targetId);
        const isPawn = Object.hasOwn(PAWN_PURCHASE_OPTIONS, action);
        const type = isPawn ? 'p' : 'n';
        const { name, sequence } = getNextRecruitmentIdentity(player, type);
        const unit = createUnit(player, type, `purchase_p${player}_${sequence}`, name);
        if (isPawn) unit.pawnWeapon = PAWN_PURCHASE_OPTIONS[action].pawnWeapon;
        castle.contents = [...getPieceContents(castle), unit];
        castle.type = getMergedPieceType(castle.contents);
        gameState.provinceRecruitmentUsed[province] = true;
        logAction(`Player ${player} purchased ${isPawn ? `a ${PAWN_PURCHASE_OPTIONS[action].label}` : 'a Horse'} in province ${province + 1}.`);
    } else if (action === 'armour' || action === 'castle') {
        applyPurchasedUpgrade(player, action, targetId);
    } else if (action === 'resource') {
        const { province, resource } = getResourceUpgradeTarget(targetId);
        resource.productionUpgraded = true;
        recordBuilderUpgrade(player, 'resources', targetId);
        const type = RESOURCE_TYPES.find(entry => entry.key === resource.type);
        logAction(`${type.icon} ${type.label} production in province ${province + 1} upgraded to 2.`);
    } else if (action === 'lucky') {
        const types = getLuckyCardTypes(targetId);
        gameState.luckyCards[player - 1].push({
            id: `lucky_${gameState.nextLuckyCardId++}`,
            type: types[Math.floor(Math.random() * types.length)]
        });
        logAction(`Player ${player} purchased a ${LUCKY_CARD_CATEGORIES[targetId].label} Lucky Card.`);
    }
    return true;
}

function renderResourcePurchaseOptions(player) {
    if (!['PLANNING', 'COMMITTED'].includes(gameState.phase)) return '';
    const options = [];
    if (gameState.committed[player - 1]) {
        options.push('<span class="resource-purchase-notice">Unlock your plan to purchase.</span>');
    }
    const add = (action, target, label) => {
        const content = `${escapeHtml(label)} · ${formatResourceCost(getResourcePurchaseCost(action, target))}`;
        options.push(renderPurchaseControl(player, action, target, label, 'resource-purchase-button', content));
    };
    const castles = [];
    const armourUnits = [];
    gameState.board.forEach((row, r) => row.forEach((square, c) =>
        getSquarePieces(square).filter(piece => piece.player === player && isTowerPiece(piece))
            .forEach(piece => getPieceContents(piece).filter(unit => !isPrisoner(unit)).forEach(unit => {
                if (getUnitType(unit) === 'r') {
                    castles.push({ unit, province: getProvinceIndex(r, c, gameState.boardSize) });
                } else if (!isMercenary(unit)) {
                    armourUnits.push(unit);
                }
            }))));
    for (const { unit, province } of castles) {
        for (const action of Object.keys(PAWN_PURCHASE_OPTIONS)) {
            add(action, `castle:${unit.id}`,
                `${PAWN_PURCHASE_OPTIONS[action].label} · Province ${province + 1} · ${getUnitName(unit)}`);
        }
        add('horse', `castle:${unit.id}`, `Horse · Province ${province + 1} · ${getUnitName(unit)}`);
    }
    if (!castles.length) {
        for (const [action, { label }] of Object.entries(PAWN_PURCHASE_OPTIONS)) {
            add(action, null, `${label} · No owned Castle`);
        }
        add('horse', null, 'Horse · No owned Castle');
    }
    armourUnits.forEach(unit => add('armour', unit.id, `Armour level 1 · ${getUnitName(unit)}`));
    if (!armourUnits.length) add('armour', null, 'Armour level 1 · No unit in a Castle');
    castles.forEach(({ unit }) => {
        const level = Math.min(2, Math.max(0, Math.floor(Number(unit.castleUpgradeLevel) || 0)) + 1);
        add('castle', unit.id, `Castle level ${level} · ${getUnitName(unit)}`);
    });
    if (!castles.length) add('castle', null, 'Castle upgrade · No owned Castle');
    const owners = getProvinceOwners(gameState.board);
    gameState.provinceResources.forEach((_, province) => {
        if (owners[province] !== player) return;
        getProvinceResources(gameState.provinceResources, province).forEach((resource, index) => {
            const type = RESOURCE_TYPES.find(entry => entry.key === resource.type);
            const position = getResourcePosition(resource, province, gameState.boardSize, gameState.biomes);
            add('resource', `${province}:${index}`,
                `${type.label} production ${resource.productionUpgraded ? 2 : 1}/2 · Province ${province + 1} · ${coordsToNotation(...position)}`);
        });
    });
    Object.entries(LUCKY_CARD_CATEGORIES).forEach(([category, { label }]) =>
        add('lucky', category, `${label} Lucky Card`));
    if (gameState.multiplayer) {
        options.push(`<button type="button" class="resource-purchase-button" data-mercenary-open${isMercenaryActionBlocked(player) || gameState.committed[player - 1] ? ' disabled' : ''}>Mercenaries</button>`);
    }
    return options.join('');
}

function renderRequirements(player, cost, conditions = []) {
    const stockpile = gameState.resources?.[player - 1] || {};
    const resources = Object.entries(cost).map(([key, required]) => {
        const available = Number(stockpile[key]) || 0;
        const resource = RESOURCE_TYPES.find(entry => entry.key === key);
        return `<span class="requirement-${available >= required ? 'met' : 'missing'}" aria-label="${resource.label}: ${available} of ${required}">${resource.icon} ${available}/${required}</span>`;
    });
    const checks = conditions.map(({ label, eligible }) =>
        `<span class="requirement-${eligible ? 'met' : 'missing'}">${escapeHtml(label)}: ${eligible ? 'eligible' : 'ineligible'}</span>`);
    return [...resources, ...checks].join(' <span aria-hidden="true">|</span> ');
}

function renderPurchaseControl(player, action, targetId, label, className = '', content = escapeHtml(label)) {
    const description = action === 'resource' ? 'Increase production from 1 to 2 per successful check. ' : '';
    const requirements = description + renderRequirements(player, getResourcePurchaseCost(action, targetId),
        getPurchaseConditions(player, action, targetId));
    const target = targetId === null ? '' : ` data-target="${escapeHtml(String(targetId))}"`;
    return `<span class="requirement-trigger" tabindex="0" data-requirements="${escapeHtml(requirements)}" aria-label="${escapeHtml(label)} requirements" aria-describedby="purchase-requirements"><button type="button" class="${className}" data-purchase="${action}"${target} aria-label="${escapeHtml(label)}"${canPurchaseResourceAction(player, action, targetId) ? '' : ' disabled'}>${content}</button></span>`;
}

function formatResourceCost(cost) {
    return Object.entries(cost).map(([key, amount]) => {
        const resource = RESOURCE_TYPES.find(entry => entry.key === key);
        return `${resource.icon}${amount}`;
    }).join(' ');
}
