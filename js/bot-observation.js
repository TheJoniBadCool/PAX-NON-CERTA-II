// Build a detached, player-scoped view before making bot decisions.
function getBotObservation(player) {
    if (!Number.isInteger(player) || player < 1 || player > PLAYERS.length ||
        !gameState.activePlayers[player - 1] || gameState.eliminated[player - 1]) {
        throw new Error('A bot observation requires an active player.');
    }

    const index = player - 1;
    const visibility = getFogVisibility(player);
    const copy = value => JSON.parse(JSON.stringify(value));
    const unitFields = [
        'id', 'player', 'type', 'name', 'experience', 'armour', 'castleId',
        'castleLetter', 'castleLabel', 'castleUpgradeLevel', 'gate', 'originalPlayer',
        'prisonerOf', 'prisonerSinceRound', 'mercenaryCompany', 'mercenaryExpiresRound',
        'routedStacks', 'routedUntilRound', 'invisibleUntilRound'
    ];
    const visibleUnit = (unit, own) => ({
        ...Object.fromEntries(unitFields
            .filter(field => unit[field] !== undefined)
            .map(field => [field, copy(unit[field])])),
        ...(own && unit.riverTransit?.phase !== undefined
            ? { riverTransit: { phase: unit.riverTransit.phase } } : {})
    });
    const rows = getBoardRows(gameState).map((row, r) => row.map((_, c) => {
        const visible = getVisiblePieces(r, c, player, visibility);
        return visible.map(piece => {
            const contents = getPieceContents(piece);
            const inspectable = piece.player === player || hasNearbyBishop(r, c, player) &&
                !isConcealedPiece(piece, r, c, player, visibility);
            if (inspectable) return {
                id: piece.id, player: piece.player, type: piece.type, inspectable: true,
                contents: contents.map(unit => visibleUnit(unit, piece.player === player))
            };
            const count = visible.length > 1 ? 1 : contents.length;
            const tower = contents.find(unit => unit.type === 'r');
            const anonymous = Array.from({ length: count }, (_, index) => ({
                id: `visible:${r}:${c}:${piece.player}:${index}`,
                player: piece.player,
                type: index === 0 ? piece.type : '?',
                ...(index === 0 && tower?.gate ? { gate: copy(tower.gate) } : {})
            }));
            return { id: piece.id, player: piece.player, type: piece.type, inspectable: false, contents: anonymous };
        });
    }));
    const board = rows.slice(0, gameState.boardSize);
    const seaBoard = gameState.seaEnabled ? rows[gameState.boardSize] || [] : [];
    const hillHeld = rows.map((row, r) => row.map((_, c) =>
        getSquarePieces(gameState.hillHeld?.[r]?.[c]).flatMap(held => {
            if (held.player !== player) return [];
            const piece = rows[r][c].find(entry => entry.player === player && entry.inspectable);
            if (!piece) return [];
            const unitIds = (held.ids || []).filter(id =>
                piece.contents.some(unit => unit.id === id));
            return unitIds.length ? [{ player: held.player, unitIds }] : [];
        })));

    return {
        player,
        round: gameState.round,
        horde: Boolean(gameState.horde?.[index]),
        victoryPoints: gameState.victoryPoints,
        resourceProductionInterval: getResourceProductionInterval(gameState.resourceProductionInterval),
        boardSize: gameState.boardSize,
        mapSeed: gameState.mapSeed,
        provinceDistribution: gameState.provinceDistribution,
        provinceSizeVariety: gameState.provinceSizeVariety,
        seaEnabled: gameState.seaEnabled === true,
        seaShape: gameState.seaShape || 'island',
        mapShape: gameState.mapShape || 'square',
        seaBoard,
        provinceCells: [...getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution || 'legacy', gameState.provinceSizeVariety || 'same',
            gameState.seaEnabled === true, gameState.seaShape || 'island', gameState.mapShape || 'square').provinceCells],
        board,
        hillHeld,
        visibility: copy(visibility),
        biomes: copy(gameState.biomes),
        provinceOwners: getProvinceOwners(gameState.board),
        provinceResources: copy(gameState.provinceResources),
        resourceSites: gameState.provinceResources.flatMap((_, province) =>
            getProvinceResources(gameState.provinceResources, province).map(resource => ({
                province, type: resource.type,
                productionChance: resource.productionChance,
                productionUpgraded: Boolean(resource.productionUpgraded),
                square: getResourcePosition(resource, province, gameState.boardSize, gameState.biomes)
            }))),
        provinceFood: copy(gameState.provinceFood),
        provinceFoodOwners: copy(gameState.provinceFoodOwners),
        provinceRecruitmentUsed: copy(gameState.provinceRecruitmentUsed || Array(16).fill(false)),
        diplomacy: copy(gameState.diplomacy),
        eliminated: [...gameState.eliminated],
        activePlayers: [...gameState.activePlayers],
        scores: [...gameState.scores],
        resources: gameState.resources.map((stock, i) =>
            i === index || gameState.showResourcesToOthers ? copy(stock) : null),
        objectives: copy(gameState.objectives[index]),
        builderProgress: copy(gameState.builderProgress?.[index] || { castles: [], resources: [] }),
        missions: copy(gameState.missionBatches[index]),
        goalAssignments: copy(gameState.botGoalAssignments?.[index] || []),
        luckyCards: copy(gameState.luckyCards[index]),
        objectiveIntel: copy(gameState.objectiveIntel[index]),
        plans: copy(gameState.plans[index]),
        forceMarch: copy(gameState.forceMarch?.[index] || []),
        immobilized: (gameState.immobilizedUntilRound?.[index] || 0) >= gameState.round,
        retreating: copy(gameState.retreating[index]),
        sieges: copy((gameState.sieges || []).filter(siege =>
            siege.attackers.some(attacker => attacker.player === player) ||
            rows[siege.towerSquare[0]]?.[siege.towerSquare[1]]
                .some(piece => piece.player === player)).map(siege => ({
            ...siege,
            attackers: siege.attackers.filter(attacker => attacker.player === player ||
                rows[attacker.sourceSquare[0]]?.[attacker.sourceSquare[1]]
                    .some(piece => piece.id === attacker.pieceId))
        })))
    };
}
