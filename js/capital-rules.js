function getOwnedCapitalTowers(player) {
    return gameState.board.flatMap(row => row.flatMap(square => getSquarePieces(square).flatMap(piece => {
        if (!piece || piece.player !== player) return [];
        return getPieceContents(piece).filter(unit =>
            getUnitType(unit) === 'r' && !isPrisoner(unit));
    })));
}

function initializeCapitals(random = Math.random) {
    gameState.capitalTowerIds = Array(PLAYERS.length).fill(null);
    gameState.horde = Array(PLAYERS.length).fill(false);
    gameState.activePlayers.forEach((active, index) => {
        if (!active) return;
        const towers = getOwnedCapitalTowers(index + 1);
        if (!towers.length) {
            gameState.horde[index] = true;
            return;
        }
        const startingCapital = gameState.startingPosition !== 'custom' &&
            towers.find(tower => tower.id.startsWith(`p${index + 1}_castle::unit::`));
        gameState.capitalTowerIds[index] = (startingCapital || towers[Math.floor(random() * towers.length)]).id;
    });
}

function reconcileCapitals(random = Math.random) {
    gameState.capitalTowerIds ||= Array(PLAYERS.length).fill(null);
    gameState.horde ||= Array(PLAYERS.length).fill(false);
    gameState.activePlayers.forEach((active, index) => {
        if (!active) {
            gameState.capitalTowerIds[index] = null;
            gameState.horde[index] = false;
            return;
        }
        const towers = getOwnedCapitalTowers(index + 1);
        if (towers.some(tower => tower.id === gameState.capitalTowerIds[index])) {
            gameState.horde[index] = false;
        } else if (!towers.length) {
            gameState.capitalTowerIds[index] = null;
            gameState.horde[index] = true;
        } else {
            gameState.capitalTowerIds[index] = towers[Math.floor(random() * towers.length)].id;
            gameState.horde[index] = false;
        }
    });
}

function isCapitalTower(piece) {
    if (!piece || piece.player < 1 || piece.player > PLAYERS.length) return false;
    const capitalId = gameState.capitalTowerIds[piece.player - 1];
    return Boolean(capitalId && getPieceContents(piece).some(unit =>
        unit.id === capitalId && getUnitType(unit) === 'r' && !isPrisoner(unit)));
}
