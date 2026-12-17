function queueRetreat(player, contents, battleSquare, released = false, round = gameState.round) {
    if (!contents.length) return;
    const reentryRound = round + 3;
    gameState.retreating[player - 1].push({
        id: `retreat_${Date.now()}_${Math.random()}`,
        player,
        released,
        contents: contents.map(unit => ({
            ...unit,
            routedStacks: released ? 0 : Math.min(ROUTED_MAX_STACKS, getRoutedStacks(unit) + 1),
            routedUntilRound: released ? 0 : reentryRound + ROUTED_COOLDOWN_ROUNDS
        })),
        battleSquare,
        reentryRound
    });
}

function hasEnemyAdjacent(row, col, player) {
    return getAdjacentMoves(row, col).some(([r, c]) => {
        return getPiecesAt(r, c).some(piece => !arePlayersFriendly(piece.player, player));
    });
}

function processRetreatsAtRoundStart() {
    for (let playerIndex = 0; playerIndex < PLAYERS.length; playerIndex++) {
        if (isPlayerImmobilized(playerIndex + 1)) continue;
        const pending = gameState.retreating[playerIndex];
        const ready = pending.filter(entry => entry.reentryRound <= gameState.round);
        gameState.retreating[playerIndex] = pending.filter(entry => entry.reentryRound > gameState.round);
        ready.forEach(entry => {
            const nearby = getTerritoriesInRange(entry.battleSquare, 3)
                .filter(({ square: [r, c], distance }) => distance > 0 &&
                    getBoardSquare(r, c) === null && isPassableSquare(r, c))
                .map(entry => entry.square);
            const safe = nearby.filter(([r, c]) => !hasEnemyAdjacent(r, c, entry.player));
            const choices = safe.length ? safe : nearby;
            if (!choices.length) {
                entry.reentryRound = gameState.round + 1;
                gameState.retreating[playerIndex].push(entry);
                logAction(`${entry.released ? `Released P${entry.player} units` : `P${entry.player} retreat`} await a free re-entry square.`);
                return;
            }
            const [r, c] = choices[Math.floor(Math.random() * choices.length)];
            const contents = entry.contents.map(unit => ({
                ...unit,
                routedUntilRound: entry.released ? 0 : gameState.round + ROUTED_COOLDOWN_ROUNDS
            }));
            contents.forEach(unit => {
                delete unit.riverTransit;
                if (isWaterBiome(getBiome(r, c))) {
                    unit.riverTransit = { phase: 'arrival', boatId: entry.id, readyRound: gameState.round };
                }
            });
            const isGray = gameState.eliminated[entry.player - 1];
            setBoardSquare(r, c, {
                id: entry.id,
                player: entry.player,
                type: getMergedPieceType(contents),
                contents,
                isGray
            });
            const location = getBiome(r, c) === 'forest' ? 'in a forest' :
                isPubliclyVisiblePiece(getBoardSquare(r, c), [[r, c]])
                    ? `at ${coordsToNotation(r, c)}` : 'in fog of war';
            logAction(`↩️ P${entry.player} ${entry.released ? 'released units' : 'retreat'} re-entered ${location}.`);
        });
    }
    renderRetreatTable();
}
