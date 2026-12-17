class GameState {
    constructor() {
        this.reset();
    }

    reset() {
        this.board = [];
        this.biomes = [];
        this.seaEnabled = true;
        this.seaShape = 'island';
        this.mapShape = 'square';
        this.seaBoard = [];
        this.riversEnabled = false;
        this.mapSeed = '';
        this.provinceDistribution = 'legacy';
        this.provinceSizeVariety = 'same';
        this.hillHeld = [];
        this.boardSize = 12;
        this.fogSight = 'small';
        this.eliminated = Array(PLAYERS.length).fill(false);
        this.capitalTowerIds = Array(PLAYERS.length).fill(null);
        this.horde = Array(PLAYERS.length).fill(false);
        this.turnIndex = 0;
        this.round = 1;
        this.phase = 'PLANNING';
        this.startingPosition = 'agreement';
        this.startingArmy = 'default';
        this.startingProvinceCount = 1;
        this.startingProvinces = Array(PLAYERS.length).fill(null);
        this.startingProvinceExtras = Array.from({ length: PLAYERS.length }, () => []);
        this.startingConfirmed = Array(PLAYERS.length).fill(false);
        this.activePlayers = Array.from({ length: PLAYERS.length }, (_, index) => index < 4);
        this.plans = Array.from({ length: PLAYERS.length }, () => []);
        this.movementPaths = Array.from({ length: PLAYERS.length }, () => []);
        this.tracingPathId = null;
        this.pendingPathAction = null;
        this.playerHighlight = null;
        this.selectedSquare = null;
        this.selectedPieceId = null;
        this.validMoves = [];
        this.lockedPieceIds = new Set();
        this.pendingMerge = null;
        this.selectedHeldPiece = null;
        this.pendingTransfer = null;
        this.retreating = Array.from({ length: PLAYERS.length }, () => []);
        this.deadPieces = Array.from({ length: PLAYERS.length }, () => []);
        this.executionCounts = Array(PLAYERS.length).fill(0);
        this.sieges = [];
        this.progressionMode = 'zero';
        this.nextUnitSequence = Array(PLAYERS.length).fill(1);
        this.customSetupBoard = null;
        this.customSetupPlayer = 0;
        this.customSetupType = 'p';
        this.multiplayer = false;
        this.committed = Array(PLAYERS.length).fill(false);
        this.planningTimeSeconds = 40;
        this.planningDeadline = null;
        this.autoBattles = false;
        this.diplomacy = createDiplomacyState();
        this.resourceTrades = [];
        this.nextResourceTradeId = 1;
        this.objectives = Array.from({ length: PLAYERS.length }, () => []);
        this.builderProgress = Array.from({ length: PLAYERS.length }, () => ({ castles: [], resources: [] }));
        this.scores = Array(PLAYERS.length).fill(0);
        this.victoryPoints = 24;
        this.defeatPoints = -24;
        this.missionBatches = Array(PLAYERS.length).fill(null);
        this.missionPoints = Array(PLAYERS.length).fill(0);
        this.pendingCapture = null;
        this.pendingBattle = null;
        this.captureRecipient = null;
        this.pendingSpoils = null;
        this.resourceMode = '16';
        this.resourceBalance = 'tiered';
        this.resourceCapitals = true;
        this.showResourcesToOthers = true;
        this.resourceProductionInterval = 1;
        this.provinceResources = Array(16).fill(null);
        this.provinceRecruitmentUsed = Array(16).fill(false);
        this.provinceFood = Array(16).fill(null);
        this.provinceFoodOwners = Array(16).fill(null);
        this.lastProvinceFoodRound = null;
        this.resources = createResourceStockpiles();
        this.lastResourceProductionRound = null;
        this.luckyCards = Array.from({ length: PLAYERS.length }, () => []);
        this.watchtowers = [];
        this.objectiveIntel = Array.from({ length: PLAYERS.length }, () => []);
        this.planningIntel = Array.from({ length: PLAYERS.length }, () => []);
        this.intelPlans = [];
        this.nextLuckyCardId = 1;
        this.immobilizedUntilRound = Array(PLAYERS.length).fill(0);
        this.forceMarch = Array.from({ length: PLAYERS.length }, () => []);
        this.mercenaryContracts = [];
        this.mercenaryAuction = null;
        this.nextMercenaryAuctionId = 1;
        this.mercenaryPlanRevisions = Array(PLAYERS.length).fill(0);
    }
}

function getHighlightedPlayer() {
    const highlight = gameState.playerHighlight;
    if (!highlight || highlight.viewer !== gameState.turnIndex ||
        !gameState.activePlayers[highlight.player - 1] ||
        gameState.phase === 'STARTING_POSITION') {
        gameState.playerHighlight = null;
        return null;
    }
    return highlight.player;
}

function readScoreThresholds(prefix = '') {
    const victory = document.getElementById(`${prefix}victory-points`);
    const defeat = document.getElementById(`${prefix}defeat-points`);
    if (!victory.reportValidity() || !defeat.reportValidity()) return null;
    return { victoryPoints: Number(victory.value), defeatPoints: Number(defeat.value) };
}

function isMercenaryActionBlocked(player) {
    return Boolean(gameState.multiplayer && (gameState.mercenaryAuction ||
        gameState.mercenaryContracts?.some(contract =>
            contract.player === player && contract.pendingPlacement)));
}

function isPlayerImmobilized(player) {
    return (gameState.immobilizedUntilRound?.[player - 1] || 0) >= gameState.round;
}

function createDiplomacyState() {
    return Array.from({ length: PLAYERS.length }, (_, index) => index)
        .flatMap(a => Array.from({ length: PLAYERS.length - a - 1 }, (_, index) => a + index + 1).map(b => ({
        players: [a, b], status: 'war', requestedBy: null, changedRound: 0
    })));
}

function recordDeadPieces(gameState, units) {
    units.forEach(unit => {
        const player = unit.originalPlayer ?? unit.player;
        if (player >= 1 && player <= gameState.deadPieces.length) {
            gameState.deadPieces[player - 1].push({ ...unit });
        }
    });
}
